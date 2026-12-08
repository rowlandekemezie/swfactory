import { fnv1a } from "../ingest/sources.ts";
import { TOPICS, type Item, type Topic } from "../domain/model.ts";

/**
 * Cover art for carousels, stories and the explore grid: one line-drawn motif per topic
 * on a dark ground, varied by a seed so no two stories look alike. Drawn like a technical
 * sketch (thin strokes, a dot grid, one filled accent), never decoration for its own sake:
 * each motif is the topic's mechanism (a loop, a filling window, nested sandboxes...).
 *
 * Served as /art/<topic>/<seed>.svg so the browser caches each one once.
 */
export interface Palette {
  bg: string;
  art: string;
  label: string;
}

export const PALETTES: Record<Topic, Palette> = {
  harness: { bg: "#0f2a24", art: "#7fd1b9", label: "Harness" },
  evals: { bg: "#1d1b3a", art: "#a8a4ff", label: "Evals" },
  context: { bg: "#2a1730", art: "#e3a6d8", label: "Context" },
  sandbox: { bg: "#2b1d12", art: "#f0b27a", label: "Sandbox" },
  "multi-agent": { bg: "#0f2533", art: "#7cc6e8", label: "Multi-agent" },
  benchmarks: { bg: "#13213a", art: "#8fb3ff", label: "Benchmarks" },
  tooling: { bg: "#1f2421", art: "#c9d6a3", label: "Tooling" },
  factory: { bg: "#241f18", art: "#e8c07a", label: "Factory" },
  mcp: { bg: "#1a2230", art: "#9fb4d6", label: "MCP" },
  security: { bg: "#2e1416", art: "#f29b9b", label: "Security" },
  cost: { bg: "#22250f", art: "#d4dc86", label: "Cost" },
};

/** An item's lead topic: the first of its tags in taxonomy order, else "factory". */
export const leadTopic = (i: Pick<Item, "tags">): Topic => (TOPICS.find((t) => i.tags.includes(t.id))?.id ?? "factory") as Topic;
export const paletteOf = (i: Pick<Item, "tags">) => PALETTES[leadTopic(i)];
export const artSeed = (id: string) => fnv1a(id).slice(0, 6);
export const artUrl = (i: Pick<Item, "id" | "tags">) => `/art/${leadTopic(i)}/${artSeed(i.id)}.svg`;
export const ART_RE = /^\/art\/([a-z-]+)\/([a-z0-9]{1,12})\.svg$/;

/** Small, fast, deterministic PRNG. */
const rng = (seed: string) => {
  let a = parseInt(seed, 36) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const f = (n: number) => Math.round(n * 10) / 10;

type Draw = (r: () => number, c: string, bg: string) => string;

const MOTIFS: Record<Topic, Draw> = {
  // The agent loop: observe → think → act → verify, with the current step lit.
  harness: (r, c, bg) => {
    const cx = 252 + r() * 30, cy = 150 + r() * 16, R = 92;
    const lit = Math.floor(r() * 4);
    const nodes = [0, 1, 2, 3].map((k) => {
      const a = -Math.PI / 2 + (k * Math.PI) / 2;
      return `<circle cx="${f(cx + R * Math.cos(a))}" cy="${f(cy + R * Math.sin(a))}" r="${k === lit ? 9 : 7}" fill="${k === lit ? c : bg}" stroke="${c}" stroke-width="2"/>`;
    });
    const a0 = -Math.PI / 2 + (lit * Math.PI) / 2, a1 = a0 + Math.PI / 2 - 0.18;
    const ex = cx + R * Math.cos(a1), ey = cy + R * Math.sin(a1);
    const bars = [0, 1, 2, 3, 4].map((k) => {
      const h = 14 + r() * 30;
      return `<rect x="${f(cx - 27 + k * 11)}" y="${f(cy + 18 - h)}" width="7" height="${f(h)}" rx="2" fill="${c}" opacity="${k === 2 ? 0.9 : 0.35}"/>`;
    });
    return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${R}" stroke="${c}" stroke-opacity=".3" stroke-width="1.5"/>
<circle cx="${f(cx)}" cy="${f(cy)}" r="58" stroke="${c}" stroke-opacity=".18" stroke-dasharray="2 6"/>
<path d="M${f(cx + R * Math.cos(a0))} ${f(cy + R * Math.sin(a0))}A${R} ${R} 0 0 1 ${f(ex)} ${f(ey)}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>
<path d="M${f(ex)} ${f(ey)}l${f(-9 * Math.cos(a1 - 0.9))} ${f(-9 * Math.sin(a1 - 0.9))}M${f(ex)} ${f(ey)}l${f(-9 * Math.cos(a1 + 2.4))} ${f(-9 * Math.sin(a1 + 2.4))}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>
${nodes.join("")}${bars.join("")}`;
  },
  // A context window filling up, with the limit drawn across it.
  context: (r, c) => {
    const x0 = 150, y0 = 62, w = 222, h = 168, n = 13, fill = 7 + Math.floor(r() * 5);
    const bars = Array.from({ length: n }, (_, k) => {
      const bh = 26 + r() * 104;
      const x = x0 + 14 + k * 15.5;
      return k < fill
        ? `<rect x="${f(x)}" y="${f(y0 + h - 14 - bh)}" width="9" height="${f(bh)}" rx="2.5" fill="${c}" opacity="${f(0.45 + (k / fill) * 0.5)}"/>`
        : `<rect x="${f(x)}" y="${f(y0 + h - 14 - bh)}" width="9" height="${f(bh)}" rx="2.5" stroke="${c}" stroke-opacity=".35" stroke-width="1.3"/>`;
    });
    return `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="12" stroke="${c}" stroke-opacity=".45" stroke-width="1.5"/>
<path d="M${x0 - 14} ${y0 + 26}H${x0 + w + 14}" stroke="${c}" stroke-width="1.5" stroke-dasharray="5 5"/>
<circle cx="${x0 - 14}" cy="${y0 + 26}" r="3.5" fill="${c}"/>${bars.join("")}`;
  },
  // Sandboxes inside sandboxes, and one path that tries to leave and stops at the wall.
  sandbox: (r, c) => {
    const cx = 258 + r() * 20, cy = 148;
    const boxes = [
      [236, 196, 0.22],
      [176, 146, 0.38],
      [116, 98, 0.6],
      [56, 48, 0.95],
    ].map(([w, h, o], k) => `<rect x="${f(cx - w! / 2 + k * 3)}" y="${f(cy - h! / 2 + k * 2)}" width="${w}" height="${h}" rx="${14 - k * 2}" stroke="${c}" stroke-opacity="${o}" stroke-width="${k === 3 ? 2.2 : 1.5}"/>`);
    const dy = (r() - 0.5) * 40;
    return `${boxes.join("")}<circle cx="${f(cx + 9)}" cy="${f(cy + 6)}" r="6" fill="${c}"/>
<path d="M${f(cx + 15)} ${f(cy + 6)}C${f(cx + 60)} ${f(cy + 6 + dy)} ${f(cx + 80)} ${f(cy + dy)} ${f(cx + 116)} ${f(cy + dy)}" stroke="${c}" stroke-width="1.6" stroke-dasharray="3 5"/>
<path d="M${f(cx + 110)} ${f(cy + dy - 7)}l12 14m0-14-12 14" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`;
  },
  // Agents as nodes around a coordinator; messages in flight on a few edges.
  "multi-agent": (r, c, bg) => {
    const hub = { x: 258 + r() * 20, y: 150 + r() * 10 };
    const nodes: Array<{ x: number; y: number }> = [];
    for (let k = 0; nodes.length < 7 && k < 200; k++) {
      const p = { x: 140 + r() * 240, y: 46 + r() * 210 };
      if (Math.hypot(p.x - hub.x, p.y - hub.y) > 70 && nodes.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 52)) nodes.push(p);
    }
    const edges = nodes.map((p) => `<path d="M${f(hub.x)} ${f(hub.y)}L${f(p.x)} ${f(p.y)}" stroke="${c}" stroke-opacity=".35" stroke-width="1.3"/>`);
    const peers = nodes.slice(0, -1).map((p, k) => (r() < 0.45 ? `<path d="M${f(p.x)} ${f(p.y)}L${f(nodes[k + 1]!.x)} ${f(nodes[k + 1]!.y)}" stroke="${c}" stroke-opacity=".2" stroke-dasharray="3 4"/>` : ""));
    const msgs = nodes.filter(() => r() < 0.5).map((p) => {
      const t = 0.35 + r() * 0.3;
      return `<circle cx="${f(hub.x + (p.x - hub.x) * t)}" cy="${f(hub.y + (p.y - hub.y) * t)}" r="3" fill="${c}"/>`;
    });
    const dots = nodes.map((p) => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(6 + r() * 3)}" fill="${bg}" stroke="${c}" stroke-width="2"/>`);
    return `${edges.join("")}${peers.join("")}${msgs.join("")}${dots.join("")}<circle cx="${f(hub.x)}" cy="${f(hub.y)}" r="14" fill="${c}"/><circle cx="${f(hub.x)}" cy="${f(hub.y)}" r="24" stroke="${c}" stroke-opacity=".3"/>`;
  },
  // A score distribution and the pass threshold that splits it.
  evals: (r, c) => {
    const n = 17, mu = 6 + r() * 6, cut = 9 + Math.floor(r() * 4), base = 236;
    const bars = Array.from({ length: n }, (_, k) => {
      const h = 14 + 150 * Math.exp(-((k - mu) ** 2) / 14) + r() * 16;
      const x = 128 + k * 15;
      return k >= cut
        ? `<rect x="${x}" y="${f(base - h)}" width="10" height="${f(h)}" rx="2.5" fill="${c}" opacity=".9"/>`
        : `<rect x="${x}" y="${f(base - h)}" width="10" height="${f(h)}" rx="2.5" stroke="${c}" stroke-opacity=".4" stroke-width="1.3"/>`;
    });
    const tx = 128 + cut * 15 - 2.5;
    return `<path d="M118 ${base + 6}H392" stroke="${c}" stroke-opacity=".35"/>${bars.join("")}
<path d="M${tx} 44V${base + 12}" stroke="${c}" stroke-width="1.6" stroke-dasharray="4 4"/><path d="M${tx - 6} 40h12l-6 8z" fill="${c}"/>`;
  },
  // A leaderboard: ranked bars, the top one filled.
  benchmarks: (r, c) => {
    let w = 214 + r() * 20;
    const rows = Array.from({ length: 6 }, (_, k) => {
      const y = 62 + k * 30;
      const row = `<circle cx="140" cy="${y + 7}" r="3" fill="${c}" opacity="${k === 0 ? 1 : 0.4}"/>
<rect x="154" y="${y}" width="${f(w)}" height="14" rx="4" ${k === 0 ? `fill="${c}"` : `fill="${c}" fill-opacity=".1" stroke="${c}" stroke-opacity=".45" stroke-width="1.2"`}/>`;
      w -= 12 + r() * 26;
      return row;
    });
    return `${rows.join("")}<path d="M154 248V44" stroke="${c}" stroke-opacity=".3" stroke-dasharray="2 4"/>`;
  },
  // Stations on a line; work piles up in front of the bottleneck.
  factory: (r, c, bg) => {
    const y = 160, xs = [128, 186, 244, 302, 360], slow = 1 + Math.floor(r() * 3);
    const pile = 3 + Math.floor(r() * 4);
    const stations = xs.map((x, k) => `<rect x="${x - 19}" y="${y - 19}" width="38" height="38" rx="9" fill="${bg}" stroke="${c}" stroke-opacity="${k === slow ? 1 : 0.45}" stroke-width="${k === slow ? 2.4 : 1.5}"/><circle cx="${x}" cy="${y}" r="${k === slow ? 5 : 3.5}" fill="${c}" opacity="${k === slow ? 1 : 0.5}"/>`);
    const queue = Array.from({ length: pile }, (_, k) => `<circle cx="${xs[slow]! + ((k % 2) - 0.5) * 12}" cy="${y - 34 - Math.floor(k / 2) * 13 - (k % 2) * 6}" r="4.5" fill="${c}"/>`);
    const moving = xs.slice(slow).map((x) => `<circle cx="${x + 29}" cy="${y}" r="3" fill="${c}" opacity=".6"/>`).slice(0, -1);
    return `<path d="M96 ${y}H392" stroke="${c}" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="2 6" stroke-linecap="round"/>${stations.join("")}${queue.join("")}${moving.join("")}
<path d="M96 ${y + 46}H392" stroke="${c}" stroke-opacity=".12"/>`;
  },
  // A hub with tool ports; a few ports wired in.
  mcp: (r, c) => {
    const hub = { x: 152, y: 150 };
    const ports: string[] = [];
    const wires: string[] = [];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 5; j++) {
        const x = 222 + i * 42, y = 66 + j * 40;
        const on = r() < 0.3;
        ports.push(`<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="4.5" ${on ? `fill="${c}"` : `stroke="${c}" stroke-opacity=".4" stroke-width="1.3"`}/>`);
        if (on) wires.push(`<path d="M${hub.x + 22} ${hub.y}H${x - 26 - i * 4}V${y}H${x - 9}" stroke="${c}" stroke-opacity=".55" stroke-width="1.4"/>`);
      }
    return `${wires.join("")}${ports.join("")}<rect x="${hub.x - 22}" y="${hub.y - 30}" width="44" height="60" rx="10" fill="${c}"/><path d="M${hub.x - 8} ${hub.y - 12}v24M${hub.x + 8} ${hub.y - 12}v24" stroke-width="3" stroke-linecap="round" stroke="#00000055"/>`;
  },
  // Rings of defence around a shield, each with a gap.
  security: (r, c) => {
    const cx = 260, cy = 150;
    const arcs = [104, 80, 56].map((R, k) => {
      const a0 = r() * Math.PI * 2, span = Math.PI * (1.2 + r() * 0.6);
      const p = (a: number) => `${f(cx + R * Math.cos(a))} ${f(cy + R * Math.sin(a))}`;
      return `<path d="M${p(a0)}A${R} ${R} 0 1 1 ${p(a0 + span)}" stroke="${c}" stroke-opacity="${0.3 + k * 0.25}" stroke-width="${1.5 + k * 0.5}" stroke-linecap="round"/>`;
    });
    return `${arcs.join("")}<path d="M${cx} ${cy - 26}l20 8v12c0 13-9 22-20 27-11-5-20-14-20-27v-12z" fill="${c}"/>
<path d="M${cx - 7} ${cy + 1}l5 5 10-11" stroke="#00000066" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
  // Cost per task stepping down (or up) over versions.
  cost: (r, c) => {
    const down = r() < 0.7;
    let y = down ? 70 : 220;
    const pts: Array<[number, number]> = [];
    for (let x = 132; x <= 372; x += 40) {
      pts.push([x, y]);
      y += (down ? 1 : -1) * (10 + r() * 28);
    }
    const d = pts.map(([x, py], k) => (k ? `H${x}V${f(py)}` : `M${x} ${f(py)}`)).join("");
    const area = `${d}H392V236H132Z`;
    return `<path d="${area}" fill="${c}" fill-opacity=".08"/><path d="M120 236H392" stroke="${c}" stroke-opacity=".35" stroke-dasharray="4 4"/>
<path d="${d}H392" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/>${pts.map(([x, py]) => `<circle cx="${x}" cy="${f(py)}" r="4" fill="${c}"/>`).join("")}`;
  },
  // A grid of shell glyphs, a few lit, and a cursor.
  tooling: (r, c) => {
    const G = ["{", "}", "<", ">", "/", "$", "#", ";", "(", ")", "[", "]", "=", "*", "~", "|", "&", ":"];
    const cells: string[] = [];
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 7; i++) {
        const lit = r() < 0.16;
        cells.push(`<text x="${150 + i * 34}" y="${78 + j * 38}" fill="${c}" opacity="${lit ? 1 : 0.28}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="20" text-anchor="middle">${G[Math.floor(r() * G.length)]!.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")}</text>`);
      }
    const ci = Math.floor(r() * 7), cj = Math.floor(r() * 5);
    return `${cells.join("")}<rect x="${142 + ci * 34}" y="${84 + cj * 38}" width="16" height="3" fill="${c}"/>`;
  },
};

export const coverArt = (topic: Topic, seed: string) => {
  const p = PALETTES[topic];
  const r = rng(seed);
  const dots: string[] = [];
  for (let y = 20; y < 500; y += 20) for (let x = 20; x < 400; x += 20) dots.push(`M${x} ${y}h.01`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" width="400" height="500" fill="none">
<defs><radialGradient id="g" cx=".72" cy=".26" r=".75"><stop offset="0" stop-color="${p.art}" stop-opacity=".16"/><stop offset="1" stop-color="${p.art}" stop-opacity="0"/></radialGradient></defs>
<rect width="400" height="500" fill="${p.bg}"/><rect width="400" height="500" fill="url(#g)"/>
<path d="${dots.join("")}" stroke="${p.art}" stroke-opacity=".16" stroke-width="2" stroke-linecap="round"/>
<g transform="translate(-26 26)">${MOTIFS[topic](r, p.art, p.bg)}</g>
</svg>`;
};

export const isTopic = (s: string): s is Topic => TOPICS.some((t) => t.id === s);

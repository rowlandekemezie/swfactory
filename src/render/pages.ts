import { glossary } from "../content/glossary.ts";
import { tracks, type Lesson, type Track } from "../content/tracks.ts";
import type { Ranked } from "../db/items.ts";
import { KINDS, TOPICS, type Item, type Kind } from "../domain/model.ts";
import { html, raw, type Raw } from "../lib/html.ts";
import { renderMarkdown } from "../lib/md.ts";
import { SITE } from "./layout.ts";

// ── helpers ──────────────────────────────────────────────────────────────
export const ago = (t: number, now = Date.now()) => {
  const s = Math.max(1, Math.round((now - t) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 45) return `${Math.round(s / 86400)}d`;
  if (s < 86400 * 400) return `${Math.round(s / (86400 * 30))}mo`;
  return `${Math.round(s / (86400 * 365))}y`;
};
const hue = (tag: string) => TOPICS.find((t) => t.id === tag)?.hue ?? 210;
const domain = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
export const itemHref = (id: string) => `/i/${encodeURIComponent(id)}`;
const kindMeta = (k: Kind) => KINDS.find((x) => x.id === k)!;
const vt = (id: string) => `t${id.replace(/[^a-z0-9]/gi, "").slice(-24)}`;

export const tagChip = (tag: string, href?: string, current = false) =>
  html`<a class="chip" style="--h:${hue(tag)}" href="${href ?? `/?tag=${tag}`}"${raw(current ? ' aria-current="true"' : "")}>#${tag}</a>`;

const kindBadge = (k: Kind) => {
  const m = kindMeta(k);
  return html`<span class="kind kind-${k}"><i>${m.glyph}</i>${m.label.replace(/s$/, "").toLowerCase()}</span>`;
};

// ── feed ─────────────────────────────────────────────────────────────────
export const feedRow = (i: Ranked, now = Date.now()) => html`<li class="row" data-id="${i.id}" data-url="${i.url}" data-href="${itemHref(i.id)}">
  <div class="score" title="Factory score: relevance × engagement × freshness"><b>${i.score}</b><span class="meter" style="--v:${Math.max(4, i.score)}%"></span></div>
  <div>
    <h2><a href="${itemHref(i.id)}" style="view-transition-name:${vt(i.id)}">${i.title}</a></h2>
    <div class="meta">
      ${kindBadge(i.kind)}
      <span>${i.source === "Hacker News" ? domain(i.url) || "news.ycombinator.com" : i.source}</span>
      <time datetime="${new Date(i.publishedAt).toISOString()}" title="${new Date(i.publishedAt).toUTCString()}">${ago(i.publishedAt, now)} ago</time>
      ${i.points != null ? html`<span>▲ ${i.points}</span>` : ""}
      ${i.discussUrl ? html`<a href="${i.discussUrl}" rel="noopener" target="_blank">${i.comments ?? 0} comments</a>` : ""}
      <span class="tags">${i.tags.slice(0, 3).map((t) => tagChip(t))}</span>
    </div>
    ${i.summary ? html`<p class="tl">${i.summary}</p>` : ""}
  </div>
  <div class="acts"><button class="save" type="button" data-save="${i.id}" aria-pressed="false" aria-label="Save" title="Save (s)">★</button></div>
</li>`;

export interface HomeData {
  items: Ranked[];
  stats: { kinds: Partial<Record<Kind, number>>; tags: Array<{ tag: string; n: number }>; week: number; lastIngest: number | null };
  q: { kind?: Kind | undefined; tag?: string | undefined; sort: "hot" | "new"; view: "list" | "cards" };
  spark: number[];
}

const sparkline = (vals: number[], color = "var(--accent)") => {
  if (vals.length < 2) return raw("");
  const max = Math.max(1, ...vals);
  const w = 100,
    h = 20;
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - (v / max) * (h - 2) - 1).toFixed(1)}`);
  return raw(
    `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`,
  );
};

const qs = (base: HomeData["q"], patch: Partial<HomeData["q"]>) => {
  const q = { ...base, ...patch };
  const p = new URLSearchParams();
  if (q.kind) p.set("kind", q.kind);
  if (q.tag) p.set("tag", q.tag);
  if (q.sort !== "hot") p.set("sort", q.sort);
  if (q.view !== "list") p.set("view", q.view);
  const s = p.toString();
  return s ? `/?${s}` : "/";
};

export const ticker = (items: Item[]) =>
  items.length
    ? html`<div class="conveyor" aria-label="Latest on the line"><div class="belt">${[...items, ...items].map(
        (i) => html`<a href="${itemHref(i.id)}" tabindex="-1"><i>${kindMeta(i.kind).glyph}</i>${i.title.length > 80 ? i.title.slice(0, 78) + "…" : i.title}</a>`,
      )}</div></div>`
    : raw("");

export const home = (d: HomeData) => {
  const total = Object.values(d.stats.kinds).reduce((a, b) => a + (b ?? 0), 0);
  const now = Date.now();
  return html`<div class="wrap">
  <section class="hero">
    <div>
      <div class="eyebrow"><span class="pulse"></span> Line running · ${d.stats.lastIngest ? `restocked ${ago(d.stats.lastIngest)} ago` : "seeded"}</div>
      <h1>The <em>software factory</em>,<br>shipped daily.</h1>
      <p>Papers, releases, threads and field notes on <strong>harness engineering</strong>: the loops, tools, context, sandboxes and evals that turn models into teams. Plus lessons you can poke at.</p>
    </div>
    <div class="gauges" aria-label="Line stats">
      <div class="gauge"><b data-count="${total}">${total}</b><span>items on the line</span>${sparkline(d.spark)}</div>
      <div class="gauge"><b>${d.stats.week}</b><span>new this week</span>${sparkline(d.spark.slice(-7), "var(--cyan)")}</div>
      <div class="gauge"><b>${tracks.reduce((a, t) => a + t.lessons.length, 0)}</b><span>hands-on lessons</span>${sparkline([1, 3, 2, 5, 4, 6, 8], "var(--lime)")}</div>
    </div>
  </section>
  <div class="controls" role="toolbar" aria-label="Feed filters">
    <div class="seg" aria-label="Sort">
      <a href="${qs(d.q, { sort: "hot" })}" aria-current="${d.q.sort === "hot"}">hot</a>
      <a href="${qs(d.q, { sort: "new" })}" aria-current="${d.q.sort === "new"}">new</a>
    </div>
    <div class="seg" aria-label="Kind">
      <a href="${qs(d.q, { kind: undefined })}" aria-current="${!d.q.kind}">all</a>
      ${KINDS.map((k) => html`<a href="${qs(d.q, { kind: k.id })}" aria-current="${d.q.kind === k.id}">${k.glyph} ${k.label.toLowerCase()}</a>`)}
    </div>
    <div class="seg" aria-label="View">
      <a href="${qs(d.q, { view: "list" })}" aria-current="${d.q.view === "list"}" title="List view">☰</a>
      <a href="${qs(d.q, { view: "cards" })}" aria-current="${d.q.view === "cards"}" title="Card view">▦</a>
      <a href="/reels${d.q.tag ? `?tag=${d.q.tag}` : ""}" title="Reels (r)">▮ reels</a>
    </div>
    <div class="chips">${TOPICS.filter((t) => d.stats.tags.some((x) => x.tag === t.id)).map((t) =>
      tagChip(t.id, qs(d.q, { tag: d.q.tag === t.id ? undefined : t.id }), d.q.tag === t.id),
    )}</div>
  </div>
  <div class="cols">
    <section aria-label="Feed">
      ${d.items.length
        ? html`<ol class="feed ${d.q.view === "cards" ? "cards" : ""}" data-feed>${d.items.map((i) => feedRow(i, now))}</ol>`
        : html`<div class="empty">Nothing on this line yet. <a href="/">Clear filters</a></div>`}
    </section>
    <aside class="rail">
      <div class="panel"><h3>Learn the craft <a href="/learn" class="muted">all →</a></h3>
        ${tracks.map(
          (t) => html`<a class="track-mini k-${t.color}" href="/learn/${t.slug}/${t.lessons[0]!.slug}" data-track="${t.slug}" data-total="${t.lessons.length}">
            <span class="ring" data-n="0/${t.lessons.length}"></span><div><b>${t.title}</b><span>${t.lessons.length} lessons · ${t.lessons.reduce((a, l) => a + l.minutes, 0)} min</span></div></a>`,
        )}
      </div>
      <div class="panel"><h3>The lab</h3>
        <a class="lab-card" href="/lab/harness"><b>⚙ Harness simulator</b><span>Tune tools, context and verifiers; watch 500 Monte-Carlo runs succeed or fail.</span></a>
        <a class="lab-card" href="/lab/factory"><b>▚ Factory floor</b><span>Add agents and reviewers to a live pipeline. Find the real bottleneck.</span></a>
      </div>
      <div class="panel"><h3>Keyboard</h3><div class="pad kbd-list">
        <kbd>j</kbd><span>next / <kbd>k</kbd> previous</span>
        <kbd>o</kbd><span>open source · <kbd>⏎</kbd> details</span>
        <kbd>s</kbd><span>save to your bench</span>
        <kbd>/</kbd><span>search everything</span>
        <kbd>r</kbd><span>reels mode</span>
        <kbd>?</kbd><span>all shortcuts</span>
      </div></div>
    </aside>
  </div>
</div>`;
};

// ── reels ────────────────────────────────────────────────────────────────
const KIND_COLOR: Record<Kind, string> = { paper: "var(--cyan)", release: "var(--lime)", discussion: "var(--amber)", post: "var(--violet)" };

export const reels = (items: Ranked[]) => html`<div class="reels" data-reels tabindex="-1">
  ${items.map(
    (i, n) => html`<section class="reel" data-id="${i.id}" data-url="${i.url}" data-href="${itemHref(i.id)}" data-title="${i.title}" style="--k:${KIND_COLOR[i.kind]}" aria-label="${n + 1} of ${items.length}">
    <div class="reel-card">
      <article class="reel-body">
        <div class="reel-glyph" aria-hidden="true">${kindMeta(i.kind).glyph}</div>
        <div class="meta mono muted" style="font-size:12px;margin-bottom:10px">${kindMeta(i.kind).label.replace(/s$/, "").toUpperCase()} · ${i.source} · ${ago(i.publishedAt)} ago · score ${i.score}</div>
        <h2><a href="${itemHref(i.id)}" style="text-decoration:none">${i.title}</a></h2>
        <p class="sum">${i.summary || "No abstract yet — open the source to read more."}</p>
        <div class="foot"><span class="tags">${i.tags.slice(0, 4).map((t) => tagChip(t, `/reels?tag=${t}`))}</span>${i.author ? html`<span>by ${i.author}</span>` : ""}</div>
      </article>
      <div class="reel-rail">
        <button type="button" data-save="${i.id}" aria-pressed="false" aria-label="Save">★</button><small>save</small>
        <a href="${i.url}" target="_blank" rel="noopener" aria-label="Open source">↗</a><small>open</small>
        <button type="button" data-share="${itemHref(i.id)}" aria-label="Copy link">⧉</button><small>share</small>
        ${i.discussUrl ? html`<a href="${i.discussUrl}" target="_blank" rel="noopener" aria-label="Discussion">¶</a><small>${i.comments ?? 0}</small>` : ""}
      </div>
    </div>
  </section>`,
  )}
</div>
<div class="reel-count" aria-hidden="true">${items.slice(0, 24).map((_, n) => html`<i class="${n === 0 ? "on" : ""}"></i>`)}</div>
<div class="reel-hint"><kbd>j</kbd>/<kbd>k</kbd> move <kbd>s</kbd> save <kbd>o</kbd> open <span>double-tap to save</span> <kbd>esc</kbd> exit</div>`;

// ── item ─────────────────────────────────────────────────────────────────
const bibtex = (i: Item) => {
  const id = i.id.replace(/^arxiv:/, "");
  const year = new Date(i.publishedAt).getUTCFullYear();
  const key = `${(i.author ?? "anon").split(/[ ,]/)[0]!.toLowerCase()}${year}${id.replace(/\D/g, "").slice(-4)}`;
  return `@misc{${key},\n  title  = {${i.title}},\n  author = {${i.author ?? ""}},\n  year   = {${year}},\n  eprint = {${id}},\n  archivePrefix = {arXiv},\n  url    = {${i.url}}\n}`;
};

export const itemPage = (i: Ranked, related: Ranked[]) => {
  const isPaper = i.id.startsWith("arxiv:");
  const ax = i.id.replace(/^arxiv:/, "");
  return html`<div class="wrap">
  <article class="item-h">
    <div class="meta mono muted" style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px">${kindBadge(i.kind)}<span>${i.source}</span><time datetime="${new Date(i.publishedAt).toISOString()}">${new Date(i.publishedAt).toDateString()}</time><span>score ${i.score}</span></div>
    <h1 style="view-transition-name:${vt(i.id)}">${i.title}</h1>
    ${i.author ? html`<p class="dim" style="margin:-4px 0 18px">${i.author}</p>` : ""}
    ${i.summary ? html`<p class="abstract">${i.summary}</p>` : ""}
    <div class="btns" style="margin-bottom:28px">
      <a class="btn pri" href="${i.url}" target="_blank" rel="noopener">Open source ↗</a>
      ${isPaper ? html`<a class="btn" href="https://arxiv.org/pdf/${ax}" target="_blank" rel="noopener">PDF</a><a class="btn" href="https://alphaxiv.org/abs/${ax}" target="_blank" rel="noopener">Discuss on alphaXiv</a>` : ""}
      ${i.discussUrl ? html`<a class="btn" href="${i.discussUrl}" target="_blank" rel="noopener">${i.comments ?? 0} comments</a>` : ""}
      <button class="btn" type="button" data-save="${i.id}" aria-pressed="false">★ Save</button>
      <button class="btn" type="button" data-share="${itemHref(i.id)}">⧉ Copy link</button>
    </div>
  </article>
  <div class="cols">
    <div style="display:grid;gap:16px">
      <div class="panel"><h3>Record</h3><div class="pad"><dl class="kv">
        <dt>id</dt><dd><code>${i.id}</code></dd>
        <dt>url</dt><dd><a href="${i.url}">${i.url}</a></dd>
        <dt>topics</dt><dd class="tags">${i.tags.map((t) => tagChip(t))}</dd>
        <dt>relevance</dt><dd>${i.relevance} <span class="muted">(keyword rules, title ×1.5)</span></dd>
        ${i.points != null ? html`<dt>engagement</dt><dd>▲ ${i.points} · ${i.comments ?? 0} comments</dd>` : ""}
        <dt>json</dt><dd><a href="/api/items/${encodeURIComponent(i.id)}">/api/items/${encodeURIComponent(i.id)}</a></dd>
      </dl></div></div>
      ${isPaper ? html`<div class="panel"><h3>Cite <button class="copy" data-copy-text="${bibtex(i)}" type="button">copy bibtex</button></h3><div class="pad"><pre class="cite">${bibtex(i)}</pre></div></div>` : ""}
    </div>
    <aside class="rail">
      <div class="panel"><h3>Related on the line</h3>
        ${related.length ? related.map((r) => html`<a class="lab-card" href="${itemHref(r.id)}"><b style="font-size:14px">${r.title}</b><span class="mono muted" style="font-size:12px">${r.source} · ${ago(r.publishedAt)} ago</span></a>`) : html`<div class="pad muted">Nothing related yet.</div>`}
      </div>
    </aside>
  </div>
</div>`;
};

// ── learn ────────────────────────────────────────────────────────────────
export const learnIndex = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Curriculum</div><h1>Learn to build the harness.</h1>
  <p>Three tracks, twelve lessons, written for engineers who ship. Every lesson has runnable-looking code and at least one thing you can drag, step through or break. Progress is saved in your browser.</p></header>
  <div class="tracks">${tracks.map(
    (t) => html`<section class="panel track k-${t.color}" data-track="${t.slug}" data-total="${t.lessons.length}">
      <span class="ring" data-n="0/${t.lessons.length}"></span>
      <h2>${t.title}</h2><p>${t.tagline}</p>
      <ol>${t.lessons.map((l) => html`<li><a href="/learn/${t.slug}/${l.slug}" data-lesson="${t.slug}/${l.slug}"><span>${l.title}</span><small>${l.minutes}m</small></a></li>`)}</ol>
    </section>`,
  )}</div>
</div>`;

const termFor = (slug: string) => glossary.find((g) => g.slug === slug);

export const widget = (name: string): string => {
  const titles: Record<string, string> = {
    "context-budget": "Context budget",
    "agent-loop": "Agent loop stepper",
    "pass-at-k": "pass@k vs pass^k",
    "harness-sim": "Harness simulator",
    "factory-sim": "Factory floor",
  };
  if (name === "harness-sim" || name === "factory-sim") {
    const href = name === "harness-sim" ? "/lab/harness" : "/lab/factory";
    const blurb =
      name === "harness-sim"
        ? "Configure tools, context window, compaction and verifiers, then run hundreds of simulated episodes to see what actually moves the success rate."
        : "A live pipeline of spec → build → verify → review → ship. Add agents and reviewers and watch where the queue forms.";
    return html`<a class="panel widget lab-card" href="${href}" style="display:block;border-top:1px solid var(--line)"><div class="wh">Lab · <b>${titles[name]!}</b></div><span>${blurb}</span> <b style="color:var(--accent)">Open the lab →</b></a>`.value;
  }
  return html`<div class="panel widget" data-widget="${name}"><div class="wh">Interactive · <b>${titles[name] ?? name}</b></div><noscript>This widget needs JavaScript.</noscript></div>`.value;
};

export const lessonPage = (t: Track, l: Lesson) => {
  const { html: body, headings } = renderMarkdown(l.body, { term: termFor, widget });
  const idx = t.lessons.indexOf(l);
  const prev = t.lessons[idx - 1];
  const next = t.lessons[idx + 1];
  const nextTrack = tracks[tracks.indexOf(t) + 1];
  return html`<div class="progress-bar" data-progress></div><div class="wrap lesson k-${t.color}">
  <nav class="side" aria-label="${t.title}">
    <a href="/learn" class="mono muted" style="font-size:12px;text-decoration:none;display:block;padding:0 8px">← all tracks</a>
    <div style="padding:14px 8px 0;font-weight:650">${t.title}</div>
    <ol>${t.lessons.map((x) => html`<li><a href="/learn/${t.slug}/${x.slug}" data-lesson="${t.slug}/${x.slug}"${raw(x === l ? ' aria-current="page"' : "")}>${x.title}</a></li>`)}</ol>
  </nav>
  <article class="prose" data-lesson-id="${t.slug}/${l.slug}">
    <div class="eyebrow">${t.title} · lesson ${idx + 1}/${t.lessons.length} · ${l.minutes} min · <a href="/learn/${t.slug}/${l.slug}.md" class="muted">.md</a></div>
    <h1>${l.title}</h1>
    <p class="dim" style="font-size:18px">${l.summary}</p>
    ${raw(body)}
    <div class="lesson-foot">
      ${prev ? html`<a class="btn" href="/learn/${t.slug}/${prev.slug}">← ${prev.title}</a>` : html`<span></span>`}
      <button class="btn" type="button" data-complete="${t.slug}/${l.slug}">✓ Mark complete</button>
      ${next
        ? html`<a class="btn pri" href="/learn/${t.slug}/${next.slug}" data-next>${next.title} →</a>`
        : nextTrack
          ? html`<a class="btn pri" href="/learn/${nextTrack.slug}/${nextTrack.lessons[0]!.slug}" data-next>Next track: ${nextTrack.title} →</a>`
          : html`<a class="btn pri" href="/lab" data-next>Go play in the lab →</a>`}
    </div>
  </article>
  <nav class="toc" aria-label="On this page"><div class="muted" style="margin-bottom:8px;text-transform:uppercase;letter-spacing:.1em;font-size:10px">On this page</div>
    ${headings.map((h) => html`<a href="#${h.id}" class="d${h.depth}">${h.text}</a>`)}
  </nav>
</div>`;
};

// ── glossary ─────────────────────────────────────────────────────────────
export const glossaryPage = () => {
  const sorted = [...glossary].sort((a, b) => a.term.localeCompare(b.term));
  return html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Reference</div><h1>Glossary</h1><p>${glossary.length} terms for the software factory. Hover any dotted term in a lesson to see its card. Every entry has a stable anchor — link to them.</p></header>
  <div class="gloss-tools"><input class="input" type="search" placeholder="Filter terms…  (press / )" data-gloss-filter aria-label="Filter glossary"><span class="mono muted" data-gloss-count style="font-size:12px">${glossary.length} terms</span></div>
  <div class="gloss">${sorted.map(
    (g) => html`<article class="panel term-card" id="${g.slug}" data-term-card="${(g.term + " " + g.short + " " + g.slug).toLowerCase()}">
      <h2><a href="#${g.slug}">${g.term}</a></h2>
      <p class="short">${g.short}</p>
      <p>${raw(renderMarkdown(g.long).html.replace(/^<p>|<\/p>$/g, ""))}</p>
      ${g.related.length ? html`<div class="tags">${g.related.map((r) => html`<a class="chip" style="--h:210" href="#${r}">${termFor(r)?.term ?? r}</a>`)}</div>` : ""}
    </article>`,
  )}</div>
</div>`;
};

// ── lab ──────────────────────────────────────────────────────────────────
export const labIndex = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Interactive</div><h1>The lab.</h1><p>Toy models with real intuitions. Everything runs in your browser, every configuration is encoded in the URL so you can share exactly what you saw.</p></header>
  <div class="lab-grid">
    <a class="panel lab-tile" href="/lab/harness"><div class="eyebrow">Simulator 01</div><h2>Harness simulator</h2><p>Pick a task, toggle tools, set the context window, choose compaction and verification. Step through one episode turn by turn, then Monte-Carlo 500 of them.</p>
      <svg width="220" height="150" viewBox="0 0 220 150" aria-hidden="true"><g fill="none" stroke-width="2"><circle cx="110" cy="80" r="52" stroke="var(--line-2)"/><circle cx="110" cy="80" r="52" stroke="var(--accent)" stroke-dasharray="80 247"/><circle cx="110" cy="80" r="30" stroke="var(--cyan)" stroke-dasharray="40 149"/></g></svg></a>
    <a class="panel lab-tile" href="/lab/factory"><div class="eyebrow">Simulator 02</div><h2>Factory floor</h2><p>A live, animated pipeline: spec → build → verify → review → ship. Staff each station with agents or humans and discover why adding agents can make lead time worse.</p>
      <svg width="240" height="120" viewBox="0 0 240 120" aria-hidden="true"><g fill="var(--panel-2)" stroke="var(--line-2)"><rect x="10" y="50" width="40" height="30" rx="4"/><rect x="70" y="50" width="40" height="30" rx="4"/><rect x="130" y="50" width="40" height="30" rx="4"/><rect x="190" y="50" width="40" height="30" rx="4"/></g><g fill="var(--accent)"><circle cx="58" cy="65" r="3"/><circle cx="120" cy="65" r="3"/><circle cx="180" cy="65" r="3"/></g></svg></a>
  </div>
</div>`;

export const harnessLab = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Lab · Simulator 01</div><h1>Harness simulator</h1><p>A stochastic toy model of a coding agent's loop. It is not a benchmark — it's a way to build intuition for how tools, context and verification interact. Change a knob, rerun, compare.</p></header>
  <div data-sim="harness"><noscript><div class="empty">The simulator needs JavaScript.</div></noscript></div>
</div>`;

export const factoryLab = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Lab · Simulator 02</div><h1>Factory floor</h1><p>Work items flow left to right. Agents are fast but make mistakes; verification catches some; humans review at their own pace. Watch throughput, WIP, lead time and escaped defects in real time.</p></header>
  <div data-sim="factory"><noscript><div class="empty">The simulator needs JavaScript.</div></noscript></div>
</div>`;

// ── search / saved / status / about ──────────────────────────────────────
export const searchPage = (q: string, results: Array<Ranked & { snippet: string }>) => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Search</div><h1>${q ? html`Results for “${q}”` : "Search the line"}</h1></header>
  <form action="/search" method="get" style="margin-bottom:20px"><input class="input" name="q" value="${q}" placeholder="harness, SWE-bench, compaction…" autofocus></form>
  ${q && !results.length ? html`<div class="empty">No matches. Try fewer words, or press <kbd>⌘K</kbd> to search lessons and glossary too.</div>` : ""}
  <ol class="feed" data-feed>${results.map(
    (r) => html`<li class="row" data-id="${r.id}" data-url="${r.url}" data-href="${itemHref(r.id)}">
      <div class="score"><b>${r.score}</b><span class="meter" style="--v:${Math.max(4, r.score)}%"></span></div>
      <div><h2><a href="${itemHref(r.id)}">${r.title}</a></h2><div class="meta">${kindBadge(r.kind)}<span>${r.source}</span><span>${ago(r.publishedAt)} ago</span></div>
      <p class="tl">${raw(r.snippet.replace(/<(?!\/?mark>)/g, "&lt;"))}</p></div>
      <div class="acts"><button class="save" type="button" data-save="${r.id}" aria-pressed="false" aria-label="Save">★</button></div>
    </li>`,
  )}</ol>
</div>`;

export const savedPage = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Your bench</div><h1>Saved</h1><p>Stored only in this browser (localStorage). Export it as JSON any time.</p></header>
  <div class="btns" style="margin-bottom:16px"><button class="btn" type="button" data-export-saved>Export JSON</button><button class="btn" type="button" data-clear-saved>Clear</button></div>
  <ol class="feed" data-saved-list><li class="empty">Loading your bench…</li></ol>
</div>`;

export interface Run {
  source: string;
  ok: number;
  fetched: number;
  kept: number;
  ms: number;
  error: string | null;
  started_at: number;
}
export const statusPage = (runs: Run[], count: number) => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Transparency</div><h1>Line status</h1><p>Every ingestion run, per source. A Cloudflare Cron Trigger fires every 30 minutes; each source is fetched with a timeout, exponential-backoff retries and bounded concurrency (Effect), classified, and upserted into D1. ${count} items on the line.</p></header>
  <div class="panel" style="overflow-x:auto;margin-bottom:80px"><table class="t"><thead><tr><th>source</th><th>status</th><th>fetched</th><th>kept</th><th>ms</th><th>when</th><th>error</th></tr></thead><tbody>
  ${runs.length ? runs.map((r) => html`<tr><td>${r.source}</td><td class="${r.ok ? "ok" : "bad"}">${r.ok ? "ok" : "fail"}</td><td>${r.fetched}</td><td>${r.kept}</td><td>${r.ms}</td><td>${ago(r.started_at)} ago</td><td class="muted">${r.error ?? ""}</td></tr>`) : html`<tr><td colspan="7" class="muted">No runs yet — the first cron tick will populate this.</td></tr>`}
  </tbody></table></div>
</div>`;

export const aboutPage = () => html`<div class="wrap" style="max-width:900px">
  <header class="page-h"><div class="eyebrow">About</div><h1>A newsroom and a classroom for the software factory.</h1>
  <p>swfactory tracks the research, tools and practice of building software with agents — and teaches the engineering discipline around them: <em>harness engineering</em>.</p></header>
  <div class="prose">
    <h2 id="stack">How it's built</h2>
    <ul>
      <li><strong>Cloudflare Workers</strong> render every page at the edge as plain HTML, with critical CSS inlined and one small ES module for interactivity. Pages are cached in the Workers Cache API with stale-while-revalidate.</li>
      <li><strong>D1</strong> stores items with an FTS5 full-text index; <strong>Cron Triggers</strong> restock the line every 30 minutes.</li>
      <li><strong>Effect</strong> runs the ingestion pipeline — typed errors, timeouts, retries with exponential backoff, bounded concurrency — and the Worker itself.</li>
      <li><strong>Alchemy</strong> declares the infrastructure (Worker, D1, cron, assets, domain) in the same TypeScript program as the code that uses it.</li>
      <li>Speculation Rules prerender the page you're about to open; cross-document View Transitions animate between them. No framework, no webfonts.</li>
    </ul>
    <h2 id="api">API — build on top of us</h2>
    <p>Everything is open and cache-friendly. No key needed.</p>
  </div>
  <div class="panel api" style="margin:12px 0 30px">
    ${[
      ["/api/items.json?kind=paper&tag=evals&sort=new&limit=20", "Ranked items, filterable by kind, tag, sort"],
      ["/api/items/arxiv%3A2310.06770", "A single item"],
      ["/api/search.json?q=context+compaction", "FTS5 full-text search with snippets"],
      ["/api/glossary.json", "All glossary terms"],
      ["/api/tracks.json", "Tracks and lessons (metadata)"],
      ["/feed.xml", "Atom feed of the top of the line"],
      ["/llms.txt", "Agent-readable site index; /llms-full.txt has every lesson in Markdown"],
      ["/learn/harness/agent-loop.md", "Any lesson as raw Markdown — append .md"],
    ].map(([p, d]) => html`<div class="api-row"><span class="verb">GET</span><div><a href="${p!}"><code>${p!}</code></a><div class="muted" style="font-size:13px">${d!}</div></div></div>`)}
  </div>
  <div class="prose" style="padding-bottom:80px">
    <h2 id="terminal">From your terminal</h2>
    <figure class="code"><figcaption><span>bash</span><button class="copy" data-copy type="button">copy</button></figcaption><pre><code>curl ${SITE.domain}            # the front page, in ANSI
curl ${SITE.domain}/learn      # the curriculum
curl -s ${SITE.domain}/api/items.json | jq '.items[0]'</code></pre></figure>
    <h2 id="ranking">How ranking works</h2>
    <p>Each item gets a transparent <strong>factory score</strong>: keyword-rule relevance (titles count 1.5×) × an engagement multiplier (log of points and comments) × freshness decay with a 96-hour half-life. Open any item to see its raw relevance. No engagement-farming, no personalization, no tracking.</p>
  </div>
</div>`;

export const notFound = (path: string) => html`<div class="wrap"><header class="page-h"><div class="eyebrow">404</div><h1>Nothing on this station.</h1>
<p><code>${path}</code> isn't part of the line. Try <kbd>⌘K</kbd>, or go back to <a href="/">the feed</a>.</p></header></div>`;

export const rawLesson = (t: Track, l: Lesson) =>
  `# ${l.title}\n\n> ${t.title} · ${l.minutes} min · ${SITE.origin}/learn/${t.slug}/${l.slug}\n\n${l.summary}\n\n${l.body
    .replace(/::widget\[([a-z-]+)\]/g, `(Interactive widget "$1" — open ${SITE.origin}/learn/${t.slug}/${l.slug} to use it.)`)
    .replace(/\[\[([a-z0-9-]+)\]\]/g, (_, s: string) => termFor(s)?.term ?? s)}\n`;

export type { Raw };

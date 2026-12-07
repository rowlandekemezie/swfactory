import { icon } from "../src/lib/icons.ts";
/* Lesson widgets. Each mounts into a server-rendered .widget panel. */
const h = (tag: string, attrs: Record<string, string> = {}, html = "") => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  return el;
};
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${Math.round(n)}`);

export const mount = (el: HTMLElement) => {
  const name = el.dataset.widget;
  if (name === "context-budget") contextBudget(el);
  else if (name === "agent-loop") agentLoop(el);
  else if (name === "pass-at-k") passAtK(el);
};

const slider = (id: string, label: string, min: number, max: number, step: number, value: number, unit = "") =>
  `<div class="field"><label for="${id}"><span>${label}</span><output id="${id}-o">${value}${unit}</output></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></div>`;

// ── context budget ────────────────────────────────────────────────────────
function contextBudget(el: HTMLElement) {
  const body = h(
    "div",
    {},
    `<div class="widget-grid">
      ${slider("cb-win", "Context window", 8, 400, 8, 200, "k")}
      ${slider("cb-sys", "System prompt + rules", 0, 20, 0.5, 3, "k")}
      ${slider("cb-tools", "Tool definitions", 0, 30, 0.5, 6, "k")}
      ${slider("cb-turn", "Tokens per turn (call + result)", 0.2, 12, 0.2, 2.4, "k")}
      ${slider("cb-turns", "Turns so far", 0, 120, 1, 30, "")}
      ${slider("cb-rag", "Retrieved docs / files", 0, 120, 1, 24, "k")}
    </div>
    <div class="field"><span class="lbl"><span>Compaction</span></span><div class="choice" role="radiogroup">
      <label><input type="radio" name="cb-c" value="none" checked>None</label>
      <label><input type="radio" name="cb-c" value="sum">Summarize at 80%</label>
      <label><input type="radio" name="cb-c" value="slide">Last 12 turns</label>
    </div></div>
    <div class="ctxbar" role="img" aria-label="Context usage by component"><span data-k="sys" style="background:var(--s1)"></span><span data-k="tools" style="background:var(--s2)"></span><span data-k="sum" style="background:var(--s3)"></span><span data-k="hist" style="background:var(--s4)"></span><span data-k="rag" style="background:var(--s5)"></span><i class="lim" style="left:80%"></i></div>
    <div class="legend"><span><i style="background:var(--s1)"></i>System</span><span><i style="background:var(--s2)"></i>Tools</span><span><i style="background:var(--s3)"></i>Summary</span><span><i style="background:var(--s4)"></i>History</span><span><i style="background:var(--s5)"></i>Retrieved</span><span><i style="background:var(--ink);width:2px;border-radius:1px"></i>80% soft limit</span></div>
    <div class="bigstat"><div><b data-o="used">—</b><span>Tokens used</span></div><div><b data-o="free">—</b><span>Headroom</span></div><div><b data-o="turns">—</b><span>Turns until full</span></div><div><b data-o="state">—</b><span>Status</span></div></div>`,
  );
  el.append(body);
  const v = (id: string) => Number((body.querySelector(`#${id}`) as HTMLInputElement).value);
  const set = (k: string, s: string) => ((body.querySelector(`[data-o="${k}"]`) as HTMLElement).textContent = s);
  const update = () => {
    for (const i of body.querySelectorAll<HTMLInputElement>("input[type=range]")) (body.querySelector(`#${i.id}-o`) as HTMLOutputElement).value = i.value + (i.id === "cb-turns" ? "" : "k");
    const win = v("cb-win") * 1000;
    const sys = v("cb-sys") * 1000;
    const tools = v("cb-tools") * 1000;
    const per = v("cb-turn") * 1000;
    const turns = v("cb-turns");
    const rag = v("cb-rag") * 1000;
    const mode = (body.querySelector('input[name="cb-c"]:checked') as HTMLInputElement).value;
    let hist = per * turns;
    let summary = 0;
    const fixed = sys + tools + rag;
    if (mode === "sum" && fixed + hist > win * 0.8) {
      // keep the last 8 turns verbatim, compress the rest ~10:1
      const keep = Math.min(turns, 8) * per;
      summary = Math.max(1500, (hist - keep) * 0.1);
      hist = keep;
    } else if (mode === "slide") hist = Math.min(turns, 12) * per;
    const used = fixed + summary + hist;
    const parts: Record<string, number> = { sys, tools, sum: summary, hist, rag };
    const scale = Math.max(win, used);
    for (const [k, n] of Object.entries(parts)) (body.querySelector(`[data-k="${k}"]`) as HTMLElement).style.width = `${(n / scale) * 100}%`;
    (body.querySelector(".lim") as HTMLElement).style.left = `${((win * 0.8) / scale) * 100}%`;
    set("used", fmt(used));
    set("free", used > win ? `−${fmt(used - win)}` : fmt(win - used));
    const left = mode === "slide" ? Infinity : Math.floor((win - used) / Math.max(1, per * (mode === "sum" ? 0.3 : 1)));
    set("turns", left === Infinity ? "∞" : left < 0 ? "0" : String(left));
    const st = body.querySelector('[data-o="state"]') as HTMLElement;
    const [cls, label] = used > win ? ["crit", "Overflow"] : used > win * 0.8 ? ["warn", "Pressure"] : ["good", "Healthy"];
    st.innerHTML = `<span style="display:inline-flex;align-items:center;gap:8px"><i class="dot ${cls}" style="width:9px;height:9px"></i>${label}</span>`;
  };
  body.addEventListener("input", update);
  update();
}

// ── agent loop stepper ────────────────────────────────────────────────────
const SCRIPT: Array<[phase: number, text: string]> = [
  [0, "observe  ← task: “tests in src/date.test.ts fail after upgrading the parser”"],
  [1, "think    the failure is probably a timezone assumption; read the failing test first"],
  [2, "act      run_tests({ path: \"src/date.test.ts\" })"],
  [0, "observe  ← 2 failed: expected 2024-03-10T00:00Z, got 2024-03-09T23:00Z"],
  [1, "think    the parser now returns local time; normalize to UTC at the boundary"],
  [2, "act      edit_file({ path: \"src/date.ts\", old_text: \"parse(s)\", new_text: \"parse(s).toUTC()\" })"],
  [0, "observe  ← edited 1 location"],
  [3, "verify   run_tests({ path: \"src\" }) → 148 passed, 0 failed"],
  [3, "verify   stop condition met: tests green, diff is 1 line, no new deps"],
];
function agentLoop(el: HTMLElement) {
  const PH = ["observe", "think", "act", "verify"];
  const body = h(
    "div",
    {},
    `<div class="loop-ring">${PH.map((p) => `<div data-p="${p}">${p}</div>`).join("")}</div><div class="loop-log" aria-live="polite"></div>
    <div class="btns" style="margin-top:14px"><button class="btn pri sm" type="button" data-a="step">${icon("step", 14)}<span>Step</span></button><button class="btn sm" type="button" data-a="play">${icon("play", 13)}<span>Play</span></button><button class="btn ghost sm" type="button" data-a="reset">${icon("reset", 14)}<span>Reset</span></button><span class="muted" style="font-size:12.5px;margin-left:auto;font-variant-numeric:tabular-nums" data-turn>Turn 0 of ${SCRIPT.length}</span></div>`,
  );
  el.append(body);
  const log = body.querySelector(".loop-log") as HTMLElement;
  let i = 0;
  let timer = 0;
  const paint = () => {
    const cur = SCRIPT[i - 1];
    body.querySelectorAll<HTMLElement>("[data-p]").forEach((d, n) => d.classList.toggle("on", !!cur && cur[0] === n));
    log.classList.toggle("idle", i === 0);
    log.textContent = i
      ? SCRIPT.slice(0, i)
          .map(([, t]) => t)
          .join("\n")
      : "Press Step to run turn 1, or Play to watch the whole loop.";
    log.scrollTop = log.scrollHeight;
    (body.querySelector("[data-turn]") as HTMLElement).textContent = `Turn ${i} of ${SCRIPT.length}${i === SCRIPT.length ? " · done" : ""}`;
  };
  const step = () => {
    if (i < SCRIPT.length) i++;
    else stop();
    paint();
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    (body.querySelector('[data-a="play"]') as HTMLElement).innerHTML = `${icon("play", 13)}<span>Play</span>`;
  };
  body.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "step") (stop(), step());
    if (a === "reset") (stop(), (i = 0), paint());
    if (a === "play") {
      if (timer) return stop();
      if (i >= SCRIPT.length) i = 0;
      (body.querySelector('[data-a="play"]') as HTMLElement).innerHTML = `${icon("pause", 14)}<span>Pause</span>`;
      timer = window.setInterval(step, 900);
    }
  });
  paint();
}

// ── pass@k ────────────────────────────────────────────────────────────────
function passAtK(el: HTMLElement) {
  const body = h(
    "div",
    {},
    `<div class="widget-grid">${slider("pk-p", "Per-attempt success p", 0.01, 0.99, 0.01, 0.6)}${slider("pk-k", "Attempts k", 1, 20, 1, 5)}</div>
    <div class="bigstat"><div><b data-o="at">—</b><span><i class="dot" style="background:var(--s1);margin-right:6px"></i>pass@k: any attempt passes</span></div><div><b data-o="hat">—</b><span><i class="dot" style="background:var(--s2);margin-right:6px"></i>pass^k: every attempt passes</span></div><div><b data-o="gap">—</b><span>The reliability gap</span></div></div>
    <div class="pk" role="img" aria-label="pass@k and pass^k as k grows from 1 to 20">
      <div class="pk-y" aria-hidden="true"><span style="top:0%">100%</span><span style="top:50%">50%</span><span style="top:100%">0%</span></div>
      <div class="pk-plot"><svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true"><g data-g></g></svg><i class="pk-dot" data-dot="at" style="background:var(--s1)"></i><i class="pk-dot" data-dot="hat" style="background:var(--s2)"></i></div>
      <div class="pk-x" aria-hidden="true"><span>k = 1</span><span>10</span><span>20</span></div>
    </div>`,
  );
  el.append(body);
  const update = () => {
    const p = Number((body.querySelector("#pk-p") as HTMLInputElement).value);
    const k = Number((body.querySelector("#pk-k") as HTMLInputElement).value);
    (body.querySelector("#pk-p-o") as HTMLOutputElement).value = p.toFixed(2);
    (body.querySelector("#pk-k-o") as HTMLOutputElement).value = String(k);
    const at = 1 - Math.pow(1 - p, k);
    const hat = Math.pow(p, k);
    const pct = (x: number) => `${(x * 100).toFixed(x > 0.999 || x < 0.001 ? 2 : 1)}%`;
    (body.querySelector('[data-o="at"]') as HTMLElement).textContent = pct(at);
    (body.querySelector('[data-o="hat"]') as HTMLElement).textContent = pct(hat);
    (body.querySelector('[data-o="gap"]') as HTMLElement).textContent = `${((at - hat) * 100).toFixed(0)} pts`;
    const fAt = (kk: number) => 1 - Math.pow(1 - p, kk);
    const fHat = (kk: number) => Math.pow(p, kk);
    const line = (f: (k: number) => number, c: string) =>
      `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${Array.from({ length: 20 }, (_, i) => `${(i / 19) * 400},${100 - f(i + 1) * 100}`).join(" ")}"/>`;
    const grid = [0, 50, 100].map((y) => `<line x1="0" x2="400" y1="${y}" y2="${y}" stroke="${y === 100 ? "var(--line-2)" : "var(--line)"}" vector-effect="non-scaling-stroke"/>`).join("");
    const x = ((k - 1) / 19) * 400;
    (body.querySelector("[data-g]") as SVGGElement).innerHTML =
      grid +
      `<line x1="${x}" x2="${x}" y1="0" y2="100" stroke="var(--ink-4)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` +
      line(fAt, "var(--s1)") +
      line(fHat, "var(--s2)");
    const place = (key: string, v: number) => {
      const d = body.querySelector<HTMLElement>(`[data-dot="${key}"]`)!;
      d.style.left = `${((k - 1) / 19) * 100}%`;
      d.style.top = `${(1 - v) * 100}%`;
    };
    place("at", fAt(k));
    place("hat", fHat(k));
  };
  body.addEventListener("input", update);
  update();
}

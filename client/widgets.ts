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
    <div class="field"><span class="lbl"><span>Compaction</span></span><div class="toggles" role="radiogroup">
      <label><input type="radio" name="cb-c" value="none" checked>none</label>
      <label><input type="radio" name="cb-c" value="sum">summarize old turns at 80%</label>
      <label><input type="radio" name="cb-c" value="slide">sliding window (last 12 turns)</label>
    </div></div>
    <div class="ctxbar" aria-label="Context usage"><span data-k="sys" style="background:var(--violet)"></span><span data-k="tools" style="background:var(--cyan)"></span><span data-k="sum" style="background:var(--amber)"></span><span data-k="hist" style="background:var(--lime)"></span><span data-k="rag" style="background:var(--rose)"></span><i class="lim" style="left:80%"></i></div>
    <div class="legend"><span><i style="background:var(--violet)"></i>system</span><span><i style="background:var(--cyan)"></i>tools</span><span><i style="background:var(--amber)"></i>summary</span><span><i style="background:var(--lime)"></i>history</span><span><i style="background:var(--rose)"></i>retrieved</span><span><i style="background:var(--rose);width:2px"></i>80% soft limit</span></div>
    <div class="bigstat"><div><b data-o="used">—</b><span>tokens used</span></div><div><b data-o="free">—</b><span>headroom</span></div><div><b data-o="turns">—</b><span>turns until full</span></div><div><b data-o="state">—</b><span>status</span></div></div>`,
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
    st.textContent = used > win ? "overflow" : used > win * 0.8 ? "pressure" : "healthy";
    st.style.color = used > win ? "var(--rose)" : used > win * 0.8 ? "var(--amber)" : "var(--lime)";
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
  [2, "act      edit_file({ path: \"src/date.ts\", find: \"parse(s)\", replace: \"parse(s).toUTC()\" })"],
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
    <div class="btns" style="margin-top:12px"><button class="btn pri" type="button" data-a="step">Step ▸</button><button class="btn" type="button" data-a="play">Play</button><button class="btn" type="button" data-a="reset">Reset</button><span class="mono muted" style="font-size:12px;align-self:center" data-turn>turn 0/${SCRIPT.length}</span></div>`,
  );
  el.append(body);
  const log = body.querySelector(".loop-log") as HTMLElement;
  let i = 0;
  let timer = 0;
  const paint = () => {
    const cur = SCRIPT[i - 1];
    body.querySelectorAll<HTMLElement>("[data-p]").forEach((d, n) => d.classList.toggle("on", !!cur && cur[0] === n));
    log.textContent = SCRIPT.slice(0, i)
      .map(([, t]) => t)
      .join("\n");
    log.scrollTop = log.scrollHeight;
    (body.querySelector("[data-turn]") as HTMLElement).textContent = `turn ${i}/${SCRIPT.length}${i === SCRIPT.length ? " · done" : ""}`;
  };
  const step = () => {
    if (i < SCRIPT.length) i++;
    else stop();
    paint();
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    (body.querySelector('[data-a="play"]') as HTMLElement).textContent = "Play";
  };
  body.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "step") (stop(), step());
    if (a === "reset") (stop(), (i = 0), paint());
    if (a === "play") {
      if (timer) return stop();
      if (i >= SCRIPT.length) i = 0;
      (body.querySelector('[data-a="play"]') as HTMLElement).textContent = "Pause";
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
    <div class="bigstat"><div><b data-o="at" style="color:var(--lime)">—</b><span>pass@k — any attempt passes</span></div><div><b data-o="hat" style="color:var(--rose)">—</b><span>pass^k — every attempt passes</span></div><div><b data-o="gap">—</b><span>the reliability gap</span></div></div>
    <svg class="chart" viewBox="0 0 400 140" preserveAspectRatio="none" aria-label="pass@k and pass^k as k grows"><g data-g></g></svg>
    <div class="legend"><span><i style="background:var(--lime)"></i>pass@k</span><span><i style="background:var(--rose)"></i>pass^k</span><span>x: k = 1…20</span></div>`,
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
    const line = (f: (k: number) => number, c: string) =>
      `<polyline fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke" points="${Array.from({ length: 20 }, (_, i) => `${(i / 19) * 400},${135 - f(i + 1) * 130}`).join(" ")}"/>`;
    const x = ((k - 1) / 19) * 400;
    (body.querySelector("[data-g]") as SVGGElement).innerHTML =
      `<line x1="0" x2="400" y1="135" y2="135" stroke="var(--line)"/><line x1="${x}" x2="${x}" y1="0" y2="140" stroke="var(--ink-3)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` +
      line((kk) => 1 - Math.pow(1 - p, kk), "var(--lime)") +
      line((kk) => Math.pow(p, kk), "var(--rose)");
  };
  body.addEventListener("input", update);
  update();
}

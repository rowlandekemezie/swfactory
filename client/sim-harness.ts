import { icon } from "../src/lib/icons.ts";
/*
 * Harness simulator — a stochastic toy model of a coding agent's loop.
 * Deliberately simple and fully visible: every number below is a modelling
 * assumption you can read, not a measurement.
 */
type Tier = "fast" | "balanced" | "deep";
type Compaction = "none" | "summarize" | "sliding";
type Verifier = "none" | "tests" | "tests+review";
type TaskId = "bugfix" | "feature" | "refactor";

interface Config {
  task: TaskId;
  tier: Tier;
  tools: { search: boolean; tests: boolean; lsp: boolean; web: boolean };
  window: number; // k tokens
  compaction: Compaction;
  verifier: Verifier;
  maxTurns: number;
  seed: number;
}

const TASKS: Record<TaskId, { label: string; steps: number; difficulty: number; ctxPerTurn: number }> = {
  bugfix: { label: "Bugfix", steps: 4, difficulty: 0, ctxPerTurn: 1 },
  feature: { label: "Feature", steps: 9, difficulty: 0.06, ctxPerTurn: 1.3 },
  refactor: { label: "Refactor", steps: 16, difficulty: 0.12, ctxPerTurn: 1.6 },
};
const TIERS: Record<Tier, { label: string; p: number; tok: number; secs: number; price: number }> = {
  fast: { label: "Fast", p: 0.6, tok: 1600, secs: 2.5, price: 0.6 },
  balanced: { label: "Balanced", p: 0.7, tok: 2400, secs: 6, price: 3 },
  deep: { label: "Deep", p: 0.79, tok: 4200, secs: 14, price: 9 },
};

const DEFAULT: Config = {
  task: "feature",
  tier: "balanced",
  tools: { search: true, tests: true, lsp: false, web: false },
  window: 128,
  compaction: "summarize",
  verifier: "tests",
  maxTurns: 40,
  seed: 7,
};

// ── seeded RNG (mulberry32) ───────────────────────────────────────────────
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Ev = { kind: "think" | "act" | "obs" | "verify" | "fail" | "err" | "compact" | "done"; text: string; ctx: number };
type Outcome = "success" | "shipped-bug" | "max-turns" | "overflow";
interface Episode {
  outcome: Outcome;
  turns: number;
  inputTokens: number;
  seconds: number;
  events: Ev[];
  ctxTrace: number[];
}

const ACTIONS = {
  good: ["read_file src/{f}.ts", "grep \"{sym}\" → 3 hits", "edit_file src/{f}.ts (+12 −4)", "edit_file src/{f}.test.ts (+20)", "read_file docs/{f}.md"],
  bad: ["edit_file src/{f}.ts — wrong function", "edit_file — breaks an import", "edit_file — off-by-one in loop", "edit_file — misread the spec"],
};
const FILES = ["router", "billing", "session", "cache", "parser", "queue", "auth", "config"];
const SYMS = ["applyDiscount", "parseHeader", "retryPolicy", "flushQueue", "Session.load"];
const fill = (s: string, r: () => number) => s.replace("{f}", FILES[Math.floor(r() * FILES.length)]!).replace("{sym}", SYMS[Math.floor(r() * SYMS.length)]!);

export const runEpisode = (c: Config, seed: number, trace = false): Episode => {
  const r = rng(seed);
  const task = TASKS[c.task];
  const tier = TIERS[c.tier];
  const win = c.window * 1000;
  const toolCount = 1 + Object.values(c.tools).filter(Boolean).length; // edit is always on
  const fixed = 3000 + toolCount * 900;
  const perTurn = tier.tok * task.ctxPerTurn + (c.tools.web ? 600 : 0);
  let history = 0;
  let summary = 0;
  let progress = 0;
  let defects = 0;
  let lostFacts = 0; // knowledge lost to compaction
  let turns = 0;
  let inputTokens = 0;
  let seconds = 0;
  const events: Ev[] = [];
  const ctxTrace: number[] = [];
  const log = (kind: Ev["kind"], text: string) => trace && events.push({ kind, text, ctx: (fixed + summary + history) / win });

  const ctxUsed = () => fixed + summary + history;
  let verifying = false;
  while (turns < c.maxTurns) {
    turns++;
    // context management before the call
    if (ctxUsed() > win * 0.8) {
      if (c.compaction === "summarize") {
        const before = history;
        summary = Math.min(win * 0.15, summary + history * 0.1);
        history = perTurn * 4;
        lostFacts += r() < 0.35 ? 1 : 0;
        log("compact", `summarized ${Math.round(before / 1000)}k tokens of history → ${Math.round(summary / 1000)}k summary`);
      } else if (c.compaction === "sliding") {
        history = perTurn * 12;
        lostFacts += r() < 0.6 ? 1 : 0;
        log("compact", "dropped oldest turns (sliding window)");
      }
    }
    if (ctxUsed() > win) {
      log("err", `context overflow: ${Math.round(ctxUsed() / 1000)}k > ${c.window}k window`);
      ctxTrace.push(ctxUsed() / win);
      return { outcome: "overflow", turns, inputTokens, seconds, events, ctxTrace };
    }
    inputTokens += ctxUsed();
    seconds += tier.secs * (0.7 + r() * 0.6) + (c.tools.tests ? 1.5 : 0.3);
    ctxTrace.push(ctxUsed() / win);

    // probability this turn's action is right
    const fill01 = ctxUsed() / win;
    let p = tier.p - task.difficulty;
    if (c.tools.search) p += 0.07;
    if (c.tools.lsp) p += 0.05;
    if (c.tools.web) p += 0.01;
    if (fill01 > 0.6) p -= (fill01 - 0.6) * 0.35; // long-context degradation
    p -= lostFacts * 0.04;
    p = Math.max(0.05, Math.min(0.97, p));

    if (!verifying && progress >= task.steps) {
      // the agent believes it's done → verification gate
      verifying = true;
      if (c.verifier === "none") {
        log("done", defects ? `declared done (${defects} hidden defect${defects > 1 ? "s" : ""} shipped)` : "declared done");
        return { outcome: defects ? "shipped-bug" : "success", turns, inputTokens, seconds, events, ctxTrace };
      }
      let caught = 0;
      for (let d = 0; d < defects; d++) {
        const testCatch = c.tools.tests ? 0.8 : 0.45;
        const reviewCatch = c.verifier === "tests+review" ? 0.5 : 0;
        if (r() < testCatch || r() < reviewCatch) caught++;
      }
      if (c.verifier === "tests+review") {
        inputTokens += ctxUsed() * 0.6;
        seconds += tier.secs * 1.5;
      }
      log("verify", `${c.verifier}: ${caught ? `${caught} defect${caught > 1 ? "s" : ""} caught` : "all checks green"}`);
      if (caught) {
        defects -= caught;
        progress -= caught; // must redo that work
        verifying = false;
        history += perTurn;
        continue;
      }
      log("done", defects ? `merged — but ${defects} defect${defects > 1 ? "s" : ""} slipped past` : "merged: verified ✓");
      return { outcome: defects ? "shipped-bug" : "success", turns, inputTokens, seconds, events, ctxTrace };
    }

    if (trace) log("think", ["plan next step", "localize the failure", "check assumptions", "decide on edit"][Math.floor(r() * 4)]!);
    if (r() < p) {
      progress++;
      log("act", fill(ACTIONS.good[Math.floor(r() * ACTIONS.good.length)]!, r));
      log("obs", `ok · progress ${progress}/${task.steps}`);
    } else {
      log("fail", fill(ACTIONS.bad[Math.floor(r() * ACTIONS.bad.length)]!, r));
      const detect = c.tools.tests ? 0.75 : c.tools.lsp ? 0.45 : 0.15;
      if (r() < detect) log("obs", c.tools.tests ? "tests red → agent notices and reverts" : "type error → agent notices");
      else if (r() < 0.55) {
        defects++;
        log("obs", "looks fine… (hidden defect introduced)");
      } else log("obs", "no visible effect");
    }
    history += perTurn;
    verifying = false;
  }
  log("err", `hit max turns (${c.maxTurns}) at progress ${progress}/${task.steps}`);
  return { outcome: "max-turns", turns, inputTokens, seconds, events, ctxTrace };
};

// ── URL state ─────────────────────────────────────────────────────────────
const encode = (c: Config) =>
  new URLSearchParams({
    task: c.task,
    tier: c.tier,
    tools: Object.entries(c.tools)
      .filter(([, v]) => v)
      .map(([k]) => k)
      .join(","),
    win: String(c.window),
    comp: c.compaction,
    ver: c.verifier,
    max: String(c.maxTurns),
    seed: String(c.seed),
  }).toString();
const decode = (s: string): Config => {
  const p = new URLSearchParams(s);
  const tools = (p.get("tools") ?? "search,tests").split(",");
  const pick = <T extends string>(v: string | null, all: readonly T[], d: T) => (all.includes(v as T) ? (v as T) : d);
  return {
    task: pick(p.get("task"), ["bugfix", "feature", "refactor"] as const, DEFAULT.task),
    tier: pick(p.get("tier"), ["fast", "balanced", "deep"] as const, DEFAULT.tier),
    tools: { search: tools.includes("search"), tests: tools.includes("tests"), lsp: tools.includes("lsp"), web: tools.includes("web") },
    window: Number(p.get("win")) || DEFAULT.window,
    compaction: pick(p.get("comp"), ["none", "summarize", "sliding"] as const, DEFAULT.compaction),
    verifier: pick(p.get("ver"), ["none", "tests", "tests+review"] as const, DEFAULT.verifier),
    maxTurns: Number(p.get("max")) || DEFAULT.maxTurns,
    seed: Number(p.get("seed")) || DEFAULT.seed,
  };
};

// ── UI ────────────────────────────────────────────────────────────────────
const radio = (name: string, opts: Array<[string, string]>, cur: string) =>
  `<div class="choice" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${v === cur ? " checked" : ""}>${l}</label>`).join("")}</div>`;

export const mount = (root: HTMLElement) => {
  let c = location.hash.length > 1 ? decode(location.hash.slice(1)) : { ...DEFAULT, tools: { ...DEFAULT.tools } };
  root.innerHTML = `<div class="sim">
  <form class="sim-controls" data-form>
    <div class="field"><span class="lbl"><span>Task</span></span>${radio("task", Object.entries(TASKS).map(([k, v]) => [k, v.label]), c.task)}<small>A one-file fix, a feature across six files, or a refactor that touches the whole codebase.</small></div>
    <div class="field"><span class="lbl"><span>Model tier</span></span>${radio("tier", Object.entries(TIERS).map(([k, v]) => [k, v.label]), c.tier)}<small>Deeper tiers act correctly more often, and spend more tokens and time per turn.</small></div>
    <div class="field"><span class="lbl"><span>Tools</span><span class="muted">Edit is always on</span></span><div class="checks">
      ${(["search", "tests", "lsp", "web"] as const).map((t) => `<label><input type="checkbox" name="tool" value="${t}"${c.tools[t] ? " checked" : ""}>${{ search: "Code search", tests: "Run tests", lsp: "Type checker", web: "Web search" }[t]}</label>`).join("")}
    </div></div>
    <div class="field"><label for="hs-win"><span>Context window</span><output data-o="win">${c.window}k</output></label><input id="hs-win" name="win" type="range" min="16" max="400" step="8" value="${c.window}"></div>
    <div class="field"><span class="lbl"><span>Compaction at 80%</span></span>${radio("comp", [["none", "None"], ["summarize", "Summarize"], ["sliding", "Sliding"]], c.compaction)}</div>
    <div class="field"><span class="lbl"><span>Verification gate</span></span>${radio("ver", [["none", "None"], ["tests", "Tests"], ["tests+review", "+ Review"]], c.verifier)}<small>Tests run before an episode can finish. Review adds a second agent that reads the diff.</small></div>
    <div class="field"><label for="hs-max"><span>Max turns</span><output data-o="max">${c.maxTurns}</output></label><input id="hs-max" name="max" type="range" min="8" max="120" step="1" value="${c.maxTurns}"></div>
    <div class="btns"><button class="btn pri" type="button" data-a="episode">${icon("play", 14)}<span>Run one episode</span></button><button class="btn" type="button" data-a="reseed">${icon("dice", 15)}<span>New seed</span></button><button class="btn ghost" type="button" data-a="share">${icon("link", 15)}<span>Share</span></button></div>
  </form>
  <div class="sim-stage">
    <p class="toy-flag">${icon("info", 14)}<span>Toy model. These numbers come from made-up rates, not from measured agents.</span></p>
    <div class="kpis">
      <div class="kpi"><span><i class="dot good"></i>Verified success</span><b data-k="success">—</b><em data-k="success-n"></em></div>
      <div class="kpi"><span><i class="dot crit"></i>Shipped a bug</span><b data-k="bug">—</b><em>Looked done, wasn't</em></div>
      <div class="kpi"><span>Mean cost per task</span><b data-k="cost">—</b><em data-k="tokens"></em></div>
      <div class="kpi"><span>Median wall time</span><b data-k="time">—</b><em data-k="p90"></em></div>
    </div>
    <div class="panel"><div class="panel-h">500 episodes, by outcome and turns used <span data-k="fails" class="muted"></span></div><div class="pad"><svg class="chart" viewBox="0 0 600 150" preserveAspectRatio="none" data-hist role="img" aria-label="Histogram of episode outcomes by turns used"></svg><div class="axis-x" data-hist-x></div>
      <div class="legend"><span><i style="background:var(--good)"></i>Success</span><span><i style="background:var(--crit)"></i>Shipped bug</span><span><i style="background:var(--warn)"></i>Hit max turns</span><span><i style="background:var(--serious)"></i>Context overflow</span></div></div></div>
    <div class="panel"><div class="panel-h"><span>Single episode <span class="muted">· seed <span data-k="seed"></span></span></span><span data-k="ep-out"></span></div>
      <div class="pad"><div class="ctxbar"><span data-ctx style="background:var(--s1);width:0"></span><i class="lim" style="left:80%"></i></div><div class="legend"><span>Context window fill</span><span data-k="ctx-pct"></span></div></div>
      <div class="timeline" data-timeline aria-live="polite"><div class="muted">Press <b>Run one episode</b> to watch the loop, turn by turn.</div></div></div>
    <p class="assumptions"><b>Model assumptions.</b> per-turn success = tier base − task difficulty + tool bonuses − long-context penalty (above 60% fill) − facts lost to compaction. Undetected mistakes become hidden defects; verification gates catch them with fixed probabilities. Costs use illustrative per-million-token prices. It's a toy — use it to reason, not to quote.</p>
  </div></div>`;

  const form = root.querySelector<HTMLFormElement>("[data-form]")!;
  const $k = (k: string) => root.querySelector<HTMLElement>(`[data-k="${k}"]`)!;
  $k("seed").textContent = String(c.seed);

  const read = () => {
    const fd = new FormData(form);
    const tools = fd.getAll("tool") as string[];
    c = {
      ...c,
      task: fd.get("task") as TaskId,
      tier: fd.get("tier") as Tier,
      tools: { search: tools.includes("search"), tests: tools.includes("tests"), lsp: tools.includes("lsp"), web: tools.includes("web") },
      window: Number(fd.get("win")),
      compaction: fd.get("comp") as Compaction,
      verifier: fd.get("ver") as Verifier,
      maxTurns: Number(fd.get("max")),
    };
    root.querySelector<HTMLOutputElement>('[data-o="win"]')!.value = `${c.window}k`;
    root.querySelector<HTMLOutputElement>('[data-o="max"]')!.value = String(c.maxTurns);
    history.replaceState(null, "", "#" + encode(c));
  };

  const monteCarlo = () => {
    const N = 500;
    const eps: Episode[] = [];
    for (let i = 0; i < N; i++) eps.push(runEpisode(c, c.seed * 7919 + i));
    const count = (o: Outcome) => eps.filter((e) => e.outcome === o).length;
    const tier = TIERS[c.tier];
    const meanTok = eps.reduce((a, e) => a + e.inputTokens, 0) / N;
    const outTok = eps.reduce((a, e) => a + e.turns * 350, 0) / N;
    const cost = (meanTok / 1e6) * tier.price + (outTok / 1e6) * tier.price * 5;
    const secs = eps.map((e) => e.seconds).sort((a, b) => a - b);
    const pct = (n: number) => `${((n / N) * 100).toFixed(1)}%`;
    $k("success").textContent = pct(count("success"));
    $k("success-n").textContent = `${count("success")}/${N} episodes`;
    $k("bug").textContent = pct(count("shipped-bug"));
    $k("cost").textContent = `$${cost.toFixed(cost < 1 ? 3 : 2)}`;
    $k("tokens").textContent = `${Math.round(meanTok / 1000)}k input tokens`;
    const fmtT = (s: number) => (s < 90 ? `${Math.round(s)}s` : `${(s / 60).toFixed(1)}m`);
    $k("time").textContent = fmtT(secs[Math.floor(N * 0.5)]!);
    $k("p90").textContent = `p90 ${fmtT(secs[Math.floor(N * 0.9)]!)}`;
    $k("fails").textContent = `${count("max-turns")} hit max turns · ${count("overflow")} overflowed`;
    // stacked histogram of turns used
    const bins = 30;
    const maxT = c.maxTurns;
    const H = Array.from({ length: bins }, () => ({ success: 0, "shipped-bug": 0, "max-turns": 0, overflow: 0 }));
    for (const e of eps) H[Math.min(bins - 1, Math.floor(((e.turns - 1) / maxT) * bins))]![e.outcome]++;
    const peak = Math.max(1, ...H.map((b) => b.success + b["shipped-bug"] + b["max-turns"] + b.overflow));
    const colors: Record<Outcome, string> = { success: "var(--good)", "shipped-bug": "var(--crit)", "max-turns": "var(--warn)", overflow: "var(--serious)" };
    const el = root.querySelector<SVGSVGElement>("[data-hist]")!;
    const VW = Math.round(el.clientWidth) || 600;
    const VH = Math.round(el.clientHeight) || 150;
    el.setAttribute("viewBox", `0 0 ${VW} ${VH}`);
    const w = VW / bins;
    const base = VH - 1.5;
    let svg = "";
    H.forEach((b, i) => {
      let y = base;
      let first = true;
      for (const o of ["success", "shipped-bug", "max-turns", "overflow"] as Outcome[]) {
        const hgt = (b[o] / peak) * (VH - 10);
        if (hgt <= 0) continue;
        // 2-unit surface gap between stacked segments, and between adjacent bars
        const h2 = first ? hgt : Math.max(0.8, hgt - 2);
        svg += `<rect x="${i * w + 1.5}" y="${y - hgt}" width="${w - 3}" height="${h2}" fill="${colors[o]}" rx="1.5"><title>${b[o]} ${o.replace("-", " ")} at about ${Math.round(((i + 0.5) / bins) * maxT)} turns</title></rect>`;
        y -= hgt;
        first = false;
      }
    });
    el.innerHTML = `<line x1="0" x2="${VW}" y1="${base + 0.5}" y2="${base + 0.5}" stroke="var(--line-2)"/>${svg}`;
    root.querySelector<HTMLElement>("[data-hist-x]")!.innerHTML = `<span>1 turn</span><span>${Math.round(maxT / 2)}</span><span>${maxT} turns</span>`;
  };

  let anim = 0;
  const episode = () => {
    cancelAnimationFrame(anim);
    clearTimeout(anim);
    const ep = runEpisode(c, c.seed, true);
    $k("seed").textContent = String(c.seed);
    const tl = root.querySelector<HTMLElement>("[data-timeline]")!;
    const bar = root.querySelector<HTMLElement>("[data-ctx]")!;
    tl.innerHTML = "";
    $k("ep-out").textContent = "";
    let i = 0;
    let turn = 0;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = () => {
      const e = ep.events[i++];
      if (!e) {
        const label: Record<Outcome, string> = { success: "✓ verified success", "shipped-bug": "✗ shipped a bug", "max-turns": "✗ ran out of turns", overflow: "✗ context overflow" };
        $k("ep-out").textContent = `${label[ep.outcome]} · ${ep.turns} turns`;
        return;
      }
      if (e.kind === "think" || e.kind === "verify" || e.kind === "compact") turn++;
      const row = document.createElement("div");
      row.className = `turn ${e.kind}`;
      row.innerHTML = `<span class="n">${String(turn).padStart(2, "0")}</span><span class="t">${e.kind}</span><span>${e.text.replace(/</g, "&lt;")}</span><span class="x">${Math.round(e.ctx * 100)}%</span>`;
      tl.append(row);
      tl.scrollTop = tl.scrollHeight;
      bar.style.width = `${Math.min(100, e.ctx * 100)}%`;
      $k("ctx-pct").textContent = `${Math.round(e.ctx * c.window)}k / ${c.window}k`;
      anim = window.setTimeout(tick, reduce ? 0 : e.kind === "think" ? 90 : 160);
    };
    tick();
  };

  let pending = 0;
  form.addEventListener("input", () => {
    read();
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(monteCarlo);
  });
  root.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "episode") episode();
    if (a === "reseed") {
      c.seed = Math.floor(Math.random() * 1e6);
      $k("seed").textContent = String(c.seed);
      history.replaceState(null, "", "#" + encode(c));
      monteCarlo();
      episode();
    }
    if (a === "share") {
      read();
      void navigator.clipboard?.writeText(location.href);
      const t = document.querySelector(".toast");
      if (t) (t.textContent = "Link to this exact configuration copied"), t.classList.add("on"), setTimeout(() => t.classList.remove("on"), 1600);
    }
  });
  read();
  monteCarlo();
};

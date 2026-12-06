/*
 * Factory floor — an animated queueing model of a software factory.
 * spec → build → verify (CI) → review → ship, with rework loops.
 */
interface Params {
  arrivals: number; // items per day
  agents: number; // agent builders
  humans: number; // human builders
  coverage: number; // 0..1 CI catch rate
  reviewers: number;
  assist: boolean; // AI-assisted review
  wip: number; // 0 = unlimited
  speed: number; // sim hours per real second
}
const PRESETS: Record<string, Params> = {
  copilot: { arrivals: 6, agents: 0, humans: 4, coverage: 0.6, reviewers: 2, assist: false, wip: 0, speed: 6 },
  flood: { arrivals: 30, agents: 14, humans: 0, coverage: 0.35, reviewers: 2, assist: false, wip: 0, speed: 6 },
  factory: { arrivals: 30, agents: 10, humans: 1, coverage: 0.85, reviewers: 3, assist: true, wip: 24, speed: 6 },
};

type Stage = "spec" | "build" | "verify" | "review" | "ship";
const STAGES: Stage[] = ["spec", "build", "verify", "review", "ship"];
const LABEL: Record<Stage, string> = { spec: "Spec", build: "Build", verify: "Verify · CI", review: "Review", ship: "Shipped" };

interface Item {
  id: number;
  stage: Stage;
  born: number;
  defects: number;
  remaining: number; // hours of work left at current station (when in service)
  inService: boolean;
  worker: "agent" | "human" | "ci" | "rev" | null;
  x: number;
  y: number;
  rework: number;
}

const rand = Math.random;
const expo = (mean: number) => -Math.log(1 - rand()) * mean;

export const mount = (root: HTMLElement) => {
  let p: Params = { ...PRESETS.factory! };
  const slider = (k: keyof Params, label: string, min: number, max: number, step: number, fmt = (v: number) => String(v)) =>
    `<div class="field"><label for="ff-${k}"><span>${label}</span><output data-o="${k}">${fmt(p[k] as number)}</output></label><input id="ff-${k}" data-p="${k}" type="range" min="${min}" max="${max}" step="${step}" value="${p[k]}"></div>`;
  root.innerHTML = `<div class="sim">
  <div class="panel sim-controls" data-form>
    <div class="field"><span class="lbl"><span>Presets</span></span><div class="toggles">
      <label><input type="radio" name="preset" value="copilot">copilot era</label><label><input type="radio" name="preset" value="flood">agent flood</label><label><input type="radio" name="preset" value="factory" checked>balanced factory</label></div></div>
    ${slider("arrivals", "Work arriving / day", 1, 60, 1)}
    ${slider("agents", "Agent builders", 0, 30, 1)}
    ${slider("humans", "Human builders", 0, 10, 1)}
    ${slider("coverage", "CI catch rate", 0, 0.98, 0.01, (v) => `${Math.round(v * 100)}%`)}
    ${slider("reviewers", "Human reviewers", 1, 10, 1)}
    <div class="field"><span class="lbl"><span>Review</span></span><div class="toggles"><label><input type="checkbox" data-p="assist"${p.assist ? " checked" : ""}>AI-assisted review (2× faster, catches fewer)</label></div></div>
    ${slider("wip", "WIP limit (0 = none)", 0, 80, 1, (v) => (v ? String(v) : "∞"))}
    ${slider("speed", "Sim speed (hours / sec)", 1, 24, 1, (v) => `${v}h/s`)}
    <div class="btns" style="padding-top:12px"><button class="btn pri" type="button" data-a="pause">❚❚ Pause</button><button class="btn" type="button" data-a="reset">↺ Reset</button></div>
    <small class="muted" style="display:block;margin-top:12px;line-height:1.4">Agents: ~1.5h per item, 30% chance of a defect. Humans: ~8h, 8%. Review: ~1.5h per item. Caught defects go back to Build. Escaped defects reach users.</small>
  </div>
  <div class="sim-stage">
    <div class="kpis">
      <div class="kpi"><b data-k="thru">0</b><span>shipped / day</span><em data-k="shipped">0 total</em></div>
      <div class="kpi"><b data-k="lead">—</b><span>mean lead time</span><em data-k="p90">p90 —</em></div>
      <div class="kpi"><b data-k="wip">0</b><span>work in progress</span><em data-k="bottleneck">bottleneck: —</em></div>
      <div class="kpi"><b data-k="escape" style="color:var(--rose)">0%</b><span>defect escape rate</span><em data-k="escaped">0 bugs shipped</em></div>
    </div>
    <div class="panel" style="padding:10px"><canvas class="floor" data-canvas aria-label="Animated factory floor"></canvas></div>
    <div class="panel"><div class="panel-h">Last 14 sim-days <span class="muted"><span style="color:var(--lime)">━</span> throughput <span style="color:var(--amber)">━</span> WIP <span style="color:var(--rose)">━</span> escapes</span></div><div class="pad"><svg class="chart" viewBox="0 0 600 140" preserveAspectRatio="none" data-chart></svg></div></div>
  </div></div>`;

  const canvas = root.querySelector<HTMLCanvasElement>("[data-canvas]")!;
  const ctx = canvas.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const col = (v: string) => css.getPropertyValue(v).trim() || "#888";
  let colors = { ink: col("--ink"), ink3: col("--ink-3"), line: col("--line-2"), panel: col("--panel-2"), amber: col("--amber"), lime: col("--lime"), rose: col("--rose"), cyan: col("--cyan"), violet: col("--violet") };
  new MutationObserver(() => {
    const c2 = getComputedStyle(document.documentElement);
    const g = (v: string) => c2.getPropertyValue(v).trim();
    colors = { ink: g("--ink"), ink3: g("--ink-3"), line: g("--line-2"), panel: g("--panel-2"), amber: g("--amber"), lime: g("--lime"), rose: g("--rose"), cyan: g("--cyan"), violet: g("--violet") };
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // ── state ──
  let items: Item[] = [];
  let t = 0; // sim hours
  let nextId = 0;
  let nextArrival = 0;
  let shipped: Item[] = [];
  let escaped = 0;
  let history: Array<{ t: number; thru: number; wip: number; esc: number }> = [];
  let lastSample = 0;
  let paused = false;
  const reset = () => {
    items = [];
    t = 0;
    nextId = 0;
    nextArrival = 0;
    shipped = [];
    escaped = 0;
    history = [];
    lastSample = 0;
  };

  // ── layout ──
  let W = 0,
    H = 0;
  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  const stationX = (s: Stage) => {
    const i = STAGES.indexOf(s);
    const m = Math.min(70, W / 10);
    return m + (i * (W - 2 * m)) / (STAGES.length - 1);
  };
  const BOX_Y = () => H * 0.56;

  // ── simulation step (dt in sim hours) ──
  const wipCount = () => items.filter((i) => i.stage !== "ship" && i.stage !== "spec").length;
  const busy = (w: Item["worker"]) => items.filter((i) => i.inService && i.worker === w).length;
  const step = (dt: number) => {
    t += dt;
    // arrivals into the spec backlog
    while (nextArrival <= t) {
      items.push({ id: nextId++, stage: "spec", born: nextArrival, defects: 0, remaining: 0, inService: false, worker: null, x: stationX("spec"), y: BOX_Y(), rework: 0 });
      nextArrival += expo(24 / p.arrivals);
    }
    // admit from spec → build respecting WIP limit (FIFO)
    for (const it of items) {
      if (it.stage !== "spec") continue;
      if (p.wip && wipCount() >= p.wip) break;
      it.stage = "build";
    }
    // service starts
    const startService = (stage: Stage, worker: NonNullable<Item["worker"]>, cap: number, mean: number) => {
      let free = cap - busy(worker);
      for (const it of items) {
        if (free <= 0) break;
        if (it.stage === stage && !it.inService) {
          it.inService = true;
          it.worker = worker;
          it.remaining = expo(mean);
          free--;
        }
      }
    };
    startService("build", "agent", p.agents, 1.5);
    startService("build", "human", p.humans, 8);
    startService("verify", "ci", 1000, 0.4);
    startService("review", "rev", p.reviewers, p.assist ? 0.75 : 1.5);
    // progress & completions
    for (const it of items) {
      if (!it.inService) continue;
      it.remaining -= dt;
      if (it.remaining > 0) continue;
      it.inService = false;
      const w = it.worker;
      it.worker = null;
      if (it.stage === "build") {
        const d = w === "agent" ? 0.3 : 0.08;
        if (rand() < d) it.defects++;
        if (rand() < d * 0.4) it.defects++;
        it.stage = "verify";
      } else if (it.stage === "verify") {
        let caught = 0;
        for (let k = 0; k < it.defects; k++) if (rand() < p.coverage) caught++;
        if (caught) {
          it.defects -= caught;
          it.stage = "build";
          it.rework++;
        } else it.stage = "review";
      } else if (it.stage === "review") {
        const catchP = p.assist ? 0.45 : 0.6;
        let caught = 0;
        for (let k = 0; k < it.defects; k++) if (rand() < catchP) caught++;
        if (caught) {
          it.defects -= caught;
          it.stage = "build";
          it.rework++;
        } else {
          it.stage = "ship";
          shipped.push({ ...it, remaining: t }); // remaining reused as ship time
          if (it.defects > 0) escaped++;
        }
      }
    }
    items = items.filter((i) => i.stage !== "ship" || false);
    if (shipped.length > 4000) shipped = shipped.slice(-2000);
    // sample metrics every sim hour
    if (t - lastSample >= 1) {
      lastSample = t;
      const day = shipped.filter((s) => s.remaining > t - 24);
      history.push({ t, thru: day.length, wip: wipCount(), esc: day.filter((s) => s.defects > 0).length });
      if (history.length > 24 * 14) history.shift();
    }
  };

  // ── render ──
  const drawStation = (s: Stage, queue: number, active: number, cap: number) => {
    const x = stationX(s);
    const y = BOX_Y();
    const w = Math.min(120, (W - 40) / 5 - 10);
    ctx.fillStyle = colors.panel;
    ctx.strokeStyle = queue > 8 && s !== "ship" ? colors.rose : colors.line;
    ctx.lineWidth = queue > 8 && s !== "ship" ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 22, w, 44, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.ink;
    ctx.font = "600 12px ui-monospace, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText(LABEL[s], x, y - 3);
    ctx.fillStyle = colors.ink3;
    ctx.font = "11px ui-monospace, Menlo, monospace";
    ctx.fillText(s === "ship" ? `${shipped.length}` : s === "spec" ? `backlog ${queue}` : `${active}/${cap === 1000 ? "∞" : cap} busy · q ${queue}`, x, y + 13);
  };
  const target = (it: Item, qIndex: number) => {
    const x = stationX(it.stage);
    const y = BOX_Y();
    if (it.inService) {
      const slot = it.id % 7;
      return [x - 30 + slot * 10, y + 40 + ((it.id >> 3) % 3) * 9];
    }
    // queue stacks upwards above the station
    const col = qIndex % 6;
    const row = Math.floor(qIndex / 6);
    return [x - 25 + col * 10, y - 36 - row * 10];
  };
  const render = () => {
    ctx.clearRect(0, 0, W, H);
    // conveyor
    ctx.strokeStyle = colors.line;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -t * 6;
    ctx.beginPath();
    ctx.moveTo(stationX("spec"), BOX_Y());
    ctx.lineTo(stationX("ship"), BOX_Y());
    ctx.stroke();
    // rework arc
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = colors.rose;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.moveTo(stationX("review"), BOX_Y() + 26);
    ctx.bezierCurveTo(stationX("review"), H - 6, stationX("build"), H - 6, stationX("build"), BOX_Y() + 26);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    const q: Record<Stage, number> = { spec: 0, build: 0, verify: 0, review: 0, ship: 0 };
    const act: Record<Stage, number> = { spec: 0, build: 0, verify: 0, review: 0, ship: 0 };
    for (const it of items) {
      const [tx, ty] = target(it, it.inService ? 0 : q[it.stage]);
      if (it.inService) act[it.stage]++;
      else q[it.stage]++;
      it.x += (tx! - it.x) * 0.18;
      it.y += (ty! - it.y) * 0.18;
    }
    for (const s of STAGES) drawStation(s, q[s], act[s], s === "build" ? p.agents + p.humans : s === "review" ? p.reviewers : s === "verify" ? 1000 : 0);
    for (const it of items) {
      if (it.stage === "spec" && q.spec > 60) continue;
      ctx.fillStyle = it.worker === "human" ? colors.cyan : it.rework ? colors.amber : it.defects ? colors.violet : colors.lime;
      ctx.beginPath();
      ctx.arc(it.x, it.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = colors.ink3;
    ctx.font = "11px ui-monospace, Menlo, monospace";
    ctx.fillText(`day ${Math.floor(t / 24) + 1} · ${String(Math.floor(t % 24)).padStart(2, "0")}:00`, 12, 18);
    let lx = 12;
    const ly = H - 10;
    for (const [c, label] of [[colors.lime, "clean"], [colors.amber, "rework"], [colors.violet, "hidden defect"], [colors.cyan, "human-built"]] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(lx + 3, ly - 4, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.ink3;
      ctx.fillText(label, lx + 10, ly);
      lx += 18 + ctx.measureText(label).width;
    }
  };

  // ── KPIs ──
  const $k = (k: string) => root.querySelector<HTMLElement>(`[data-k="${k}"]`)!;
  const kpis = () => {
    const recent = shipped.filter((s) => s.remaining > t - 24 * 3);
    const days = Math.min(3, Math.max(t / 24, 0.25));
    $k("thru").textContent = (recent.length / days).toFixed(1);
    $k("shipped").textContent = `${shipped.length} total`;
    const leads = recent.map((s) => s.remaining - s.born).sort((a, b) => a - b);
    const fmt = (h: number) => (h < 48 ? `${h.toFixed(1)}h` : `${(h / 24).toFixed(1)}d`);
    $k("lead").textContent = leads.length ? fmt(leads.reduce((a, b) => a + b, 0) / leads.length) : "—";
    $k("p90").textContent = leads.length ? `p90 ${fmt(leads[Math.floor(leads.length * 0.9)]!)}` : "p90 —";
    $k("wip").textContent = String(wipCount());
    const qs: Array<[string, number]> = [
      ["backlog", items.filter((i) => i.stage === "spec").length],
      ["build", items.filter((i) => i.stage === "build" && !i.inService).length],
      ["review", items.filter((i) => i.stage === "review" && !i.inService).length],
    ];
    qs.sort((a, b) => b[1] - a[1]);
    $k("bottleneck").textContent = qs[0]![1] > 3 ? `bottleneck: ${qs[0]![0]}` : "flowing";
    $k("escape").textContent = shipped.length ? `${((escaped / shipped.length) * 100).toFixed(1)}%` : "0%";
    $k("escaped").textContent = `${escaped} bugs shipped`;
    // chart
    if (history.length > 1) {
      const maxV = Math.max(4, ...history.map((h) => Math.max(h.thru, h.wip)));
      const line = (f: (h: (typeof history)[number]) => number, c: string) =>
        `<polyline fill="none" stroke="${c}" stroke-width="1.8" vector-effect="non-scaling-stroke" points="${history.map((h, i) => `${(i / (24 * 14 - 1)) * 600},${136 - (f(h) / maxV) * 128}`).join(" ")}"/>`;
      root.querySelector("[data-chart]")!.innerHTML =
        `<line x1="0" x2="600" y1="136.5" y2="136.5" stroke="var(--line-2)"/>` + line((h) => h.wip, "var(--amber)") + line((h) => h.thru, "var(--lime)") + line((h) => h.esc, "var(--rose)");
    }
  };

  // ── loop ──
  let last = performance.now();
  let frame = 0;
  let visible = true;
  new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting)).observe(canvas);
  const loop = (now: number) => {
    const dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused && visible && !document.hidden) {
      const simDt = dtReal * p.speed;
      const sub = Math.ceil(simDt / 0.05);
      for (let i = 0; i < sub; i++) step(simDt / sub);
      render();
      if (++frame % 10 === 0) kpis();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // ── controls ──
  const form = root.querySelector<HTMLElement>("[data-form]")!;
  const syncInputs = () => {
    for (const el of form.querySelectorAll<HTMLInputElement>("[data-p]")) {
      const k = el.dataset.p as keyof Params;
      if (el.type === "checkbox") el.checked = p.assist;
      else el.value = String(p[k]);
      const o = form.querySelector<HTMLOutputElement>(`[data-o="${k}"]`);
      if (o) o.value = k === "coverage" ? `${Math.round(p.coverage * 100)}%` : k === "wip" ? (p.wip ? String(p.wip) : "∞") : k === "speed" ? `${p.speed}h/s` : String(p[k]);
    }
  };
  form.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.name === "preset") {
      p = { ...PRESETS[el.value]! };
      reset();
    } else if (el.dataset.p === "assist") p.assist = el.checked;
    else if (el.dataset.p) (p as unknown as Record<string, number>)[el.dataset.p] = Number(el.value);
    syncInputs();
  });
  root.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!a) return;
    if (a.dataset.a === "pause") {
      paused = !paused;
      a.textContent = paused ? "▸ Resume" : "❚❚ Pause";
    }
    if (a.dataset.a === "reset") reset();
  });
  syncInputs();
};

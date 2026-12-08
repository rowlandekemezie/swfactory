/* swfactory client: one small module, progressive enhancement only. */
import { icon, type IconName } from "../src/lib/icons.ts";
import { mount as mountSocial, step } from "./social.ts";
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T & Element>(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];

// ── storage (never throws) ────────────────────────────────────────────────
const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};

// ── toast ─────────────────────────────────────────────────────────────────
let toastTimer = 0;
export const toast = (msg: string) => {
  const t = $(".toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove("on"), 1600);
};

// ── theme ─────────────────────────────────────────────────────────────────
const toggleTheme = () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : !matchMedia("(prefers-color-scheme: light)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch {}
};

// ── saves ─────────────────────────────────────────────────────────────────
interface Saved {
  id: string;
  title: string;
  url: string;
  href: string;
  at: number;
}
const saves = () => store.get<Record<string, Saved>>("saved", {});
const paintSaves = () => {
  const s = saves();
  for (const b of $$<HTMLButtonElement>("[data-save]")) b.setAttribute("aria-pressed", String(!!s[b.dataset.save!]));
};
const toggleSave = (id: string, ctx?: Element | null) => {
  const s = saves();
  if (s[id]) {
    delete s[id];
    toast("Removed from your bench");
  } else {
    const host = ctx?.closest<HTMLElement>("[data-id]") ?? document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const title = host?.dataset.title ?? host?.querySelector("h2")?.textContent ?? document.querySelector("h1")?.textContent ?? id;
    s[id] = { id, title: title.trim(), url: host?.dataset.url ?? location.href, href: host?.dataset.href ?? location.pathname, at: Date.now() };
    toast("★ Saved to your bench");
  }
  store.set("saved", s);
  paintSaves();
};

// ── copy ──────────────────────────────────────────────────────────────────
const copy = async (text: string, label = "Copied") => {
  try {
    await navigator.clipboard.writeText(text);
    toast(label);
  } catch {
    toast("Copy failed");
  }
};

// ── learning progress ─────────────────────────────────────────────────────
const progress = () => new Set(store.get<string[]>("progress", []));
const paintProgress = () => {
  const p = progress();
  for (const a of $$("[data-lesson]")) a.classList.toggle("done", p.has(a.dataset.lesson!));
  for (const t of $$("[data-track]")) {
    const total = Number(t.dataset.total);
    const n = [...p].filter((x) => x.startsWith(t.dataset.track + "/")).length;
    const ring = $(".ring", t);
    if (ring) {
      ring.style.setProperty("--p", String(Math.round((n / total) * 100)));
      ring.dataset.n = `${n}/${total}`;
    }
  }
  const btn = $<HTMLButtonElement>("[data-complete]");
  if (btn) {
    const done = p.has(btn.dataset.complete!);
    btn.classList.toggle("done", done);
    btn.innerHTML = `${icon("check", 15)}<span>${done ? "Completed" : "Mark complete"}</span>`;
  }
};
const complete = (id: string, on = true) => {
  const p = progress();
  if (on) p.add(id);
  else p.delete(id);
  store.set("progress", [...p]);
  paintProgress();
};

// ── command palette ───────────────────────────────────────────────────────
interface Cmd {
  g: IconName;
  label: string;
  hint: string;
  run: () => void;
  sec: string;
}
const go = (href: string) => () => (location.href = href);
let index: Cmd[] | null = null;
const loadIndex = async (): Promise<Cmd[]> => {
  if (index) return index;
  const base: Cmd[] = [
    ["feed", "Feed", "/"],
    ["reels", "Reels", "/reels"],
    ["book", "Learn", "/learn"],
    ["step", "Harness simulator", "/lab/harness"],
    ["status", "Factory floor simulator", "/lab/factory"],
    ["hash", "Glossary", "/glossary"],
    ["bookmark", "Saved", "/saved"],
    ["info", "Line status", "/status"],
    ["terminal", "About and API", "/about"],
    ["paper", "Papers only", "/?kind=paper"],
    ["release", "Releases only", "/?kind=release"],
  ].map(([g, label, href]) => ({ g: g as IconName, label: label!, hint: href!, run: go(href!), sec: "Go to" }));
  const actions: Cmd[] = [
    { g: "theme", label: "Toggle theme", hint: "t", run: toggleTheme, sec: "Actions" },
    { g: "dice", label: "Random lesson", hint: "", run: () => void randomLesson(), sec: "Actions" },
    { g: "link", label: "Copy page link", hint: "", run: () => void copy(location.href, "Link copied"), sec: "Actions" },
    { g: "command", label: "Keyboard shortcuts", hint: "?", run: () => openHelp(), sec: "Actions" },
  ];
  try {
    const [tracks, gloss] = await Promise.all([
      fetch("/api/tracks.json").then((r) => r.json() as Promise<Array<{ slug: string; title: string; lessons: Array<{ title: string; url: string; minutes: number }> }>>),
      fetch("/api/glossary.json").then((r) => r.json() as Promise<Array<{ slug: string; term: string; short: string }>>),
    ]);
    const lessons = tracks.flatMap((t) => t.lessons.map((l) => ({ g: "book" as const, label: l.title, hint: `${t.title} · ${l.minutes} min`, run: go(l.url), sec: "Lessons" })));
    const terms = gloss.map((g) => ({ g: "hash" as const, label: g.term, hint: g.short, run: go(`/glossary#${g.slug}`), sec: "Glossary" }));
    index = [...base, ...actions, ...lessons, ...terms];
  } catch {
    index = [...base, ...actions];
  }
  return index;
};
const randomLesson = async () => {
  const l = (await loadIndex()).filter((c) => c.sec === "Lessons");
  l[Math.floor(Math.random() * l.length)]?.run();
};
const fuzzy = (q: string, s: string) => {
  s = s.toLowerCase();
  if (s.includes(q)) return 100 - s.indexOf(q);
  let i = 0;
  let score = 0;
  for (const ch of s) if (ch === q[i]) (i++, (score += 1));
  return i === q.length ? score : -1;
};

let palette: HTMLDialogElement | null = null;
const openPalette = async (initial = "") => {
  if (!palette) {
    palette = document.createElement("dialog");
    palette.className = "palette";
    palette.innerHTML = `<div class="field-row">${icon("search", 17)}<input type="text" placeholder="Search papers, lessons and terms, or run a command" aria-label="Command palette" autocomplete="off" spellcheck="false"></div><ul role="listbox"></ul><footer><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>⏎</kbd> Open</span><span><kbd>esc</kbd> Close</span></footer>`;
    document.body.append(palette);
    const input = $<HTMLInputElement>("input", palette)!;
    const list = $<HTMLUListElement>("ul", palette)!;
    let results: Cmd[] = [];
    let sel = 0;
    let seq = 0;
    const paint = () => {
      let sec = "";
      list.innerHTML = results
        .map((r, i) => {
          const head = r.sec !== sec ? `<li class="sec" role="presentation">${(sec = r.sec)}</li>` : "";
          return `${head}<li role="option" data-i="${i}" aria-selected="${i === sel}"><span class="g">${icon(r.g, 16)}</span><span>${escapeHtml(r.label)}</span><small>${escapeHtml(r.hint)}</small></li>`;
        })
        .join("");
      list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    };
    const update = async () => {
      const q = input.value.trim().toLowerCase();
      const my = ++seq;
      const idx = await loadIndex();
      const local = q
        ? idx
            .map((c) => ({ c, s: Math.max(fuzzy(q, c.label), fuzzy(q, c.hint) - 20) }))
            .filter((x) => x.s >= 0)
            .sort((a, b) => b.s - a.s)
            .slice(0, 12)
            .map((x) => x.c)
        : idx.filter((c) => c.sec === "Go to" || c.sec === "Actions");
      results = local;
      sel = 0;
      paint();
      if (q.length >= 2) {
        await new Promise((r) => setTimeout(r, 110));
        if (my !== seq) return;
        try {
          const res = (await fetch(`/api/search.json?q=${encodeURIComponent(q)}&limit=8`).then((r) => r.json())) as {
            results: Array<{ id: string; title: string; source: string }>;
          };
          if (my !== seq) return;
          results = [...local, ...res.results.map((r) => ({ g: "paper" as IconName, label: r.title, hint: r.source, run: go(`/i/${encodeURIComponent(r.id)}`), sec: "On the line" }))];
          results.push({ g: "search", label: `Full search for “${input.value.trim()}”`, hint: "", run: go(`/search?q=${encodeURIComponent(input.value.trim())}`), sec: "On the line" });
          paint();
        } catch {}
      }
    };
    input.addEventListener("input", update);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) (sel = Math.min(results.length - 1, sel + 1)), paint(), e.preventDefault();
      else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) (sel = Math.max(0, sel - 1)), paint(), e.preventDefault();
      else if (e.key === "Enter") {
        e.preventDefault();
        const r = results[sel];
        palette!.close();
        r?.run();
      }
    });
    list.addEventListener("click", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[data-i]");
      if (!li) return;
      palette!.close();
      results[Number(li.dataset.i)]?.run();
    });
    list.addEventListener("mousemove", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[data-i]");
      if (li && Number(li.dataset.i) !== sel) (sel = Number(li.dataset.i)), paint();
    });
    palette.addEventListener("click", (e) => e.target === palette && palette!.close());
    (palette as HTMLDialogElement & { _update?: () => void })._update = update;
  }
  const input = $<HTMLInputElement>("input", palette)!;
  input.value = initial;
  palette.showModal();
  input.focus();
  (palette as HTMLDialogElement & { _update?: () => void })._update?.();
};
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ── help ──────────────────────────────────────────────────────────────────
const openHelp = () => {
  let d = $<HTMLDialogElement>("dialog.help");
  if (!d) {
    d = document.createElement("dialog");
    d.className = "help";
    const mod = /Mac|iP(hone|ad|od)/.test(navigator.platform) ? "⌘" : "Ctrl";
    const groups: Array<[string, Array<[string, string]>]> = [
      ["Anywhere", [[`${mod} K`, "Command palette"], ["/", "Search"], ["t", "Toggle theme"], ["?", "This list"], ["esc", "Close"]]],
      ["In the feed", [["j k", "Next and previous post"], ["← →", "Flip through a carousel"], ["enter", "Open the post"], ["o", "Open the source"], ["s", "Save or unsave"], ["r", "Reels"]]],
      ["Go to", [["g h", "Home"], ["g e", "Explore"], ["g l", "Learn"], ["g x", "Lab"], ["g g", "Glossary"], ["g s", "Saved"]]],
    ];
    const keys = (k: string) => k.split(" ").map((x) => `<kbd>${x}</kbd>`).join("");
    d.innerHTML = `<h2>Keyboard shortcuts</h2>${groups
      .map(([h, rows]) => `<section><h3>${h}</h3><dl class="kbd-list">${rows.map(([k, v]) => `<dt>${keys(k)}</dt><dd>${v}</dd>`).join("")}</dl></section>`)
      .join("")}`;
    d.addEventListener("click", () => d!.close());
    document.body.append(d);
  }
  d.showModal();
};

// ── feed keyboard navigation ──────────────────────────────────────────────
let cur = -1;
const rows = () => $$(".row, .reel, .post:not(.detail)");
const select = (i: number) => {
  const r = rows();
  if (!r.length) return;
  cur = Math.max(0, Math.min(r.length - 1, i));
  r.forEach((el, n) => el.classList.toggle("sel", n === cur && !el.classList.contains("reel")));
  r[cur]!.scrollIntoView({ block: document.body.classList.contains("reels-body") ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
};
const currentRow = () => rows()[cur] ?? null;

let gPending = 0;
const onKey = (e: KeyboardEvent) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    void openPalette();
    return;
  }
  const t = e.target as HTMLElement;
  if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable], dialog")) return;
  const now = Date.now();
  if (now - gPending < 800) {
    gPending = 0;
    const dest = { h: "/", e: "/explore", l: "/learn", g: "/glossary", x: "/lab", s: "/saved", r: "/reels" }[e.key];
    if (dest) location.href = dest;
    return;
  }
  const row = currentRow();
  switch (e.key) {
    case "/": {
      e.preventDefault();
      const gf = $<HTMLInputElement>("[data-gloss-filter]");
      if (gf) gf.focus();
      else void openPalette();
      break;
    }
    case "?":
      openHelp();
      break;
    case "j":
    case "ArrowDown":
      if (!rows().length || (e.key === "ArrowDown" && !document.body.classList.contains("reels-body"))) return;
      e.preventDefault();
      select(cur + 1);
      break;
    case "k":
    case "ArrowUp":
      if (!rows().length || (e.key === "ArrowUp" && !document.body.classList.contains("reels-body"))) return;
      e.preventDefault();
      select(cur - 1);
      break;
    case " ":
      if (document.body.classList.contains("reels-body")) (e.preventDefault(), select(cur + (e.shiftKey ? -1 : 1)));
      break;
    case "ArrowLeft":
    case "ArrowRight": {
      const car = row?.querySelector(".car");
      if (car && step(car, e.key === "ArrowRight" ? 1 : -1)) e.preventDefault();
      break;
    }
    case "o":
      if (row?.dataset.url) window.open(row.dataset.url, "_blank", "noopener");
      break;
    case "Enter":
      if (row?.dataset.href) location.href = row.dataset.href;
      break;
    case "s":
      if (row?.dataset.id) toggleSave(row.dataset.id, row);
      break;
    case "x":
      row?.classList.toggle("open");
      break;
    case "r":
      if (!document.body.classList.contains("reels-body")) location.href = "/reels" + location.search;
      break;
    case "t":
      toggleTheme();
      break;
    case "g":
      gPending = now;
      break;
    case "Escape":
      if (document.body.classList.contains("reels-body")) location.href = "/";
      break;
  }
};

// ── hovercards ────────────────────────────────────────────────────────────
const hovercards = () => {
  const card = $(".hovercard");
  if (!card) return;
  let hideT = 0;
  document.addEventListener("pointerover", (e) => {
    const a = (e.target as Element).closest<HTMLElement>("a.term");
    if (!a) return;
    clearTimeout(hideT);
    card.innerHTML = `<b>${escapeHtml(a.textContent ?? "")}</b>${escapeHtml(a.dataset.short ?? "")}`;
    card.hidden = false;
    const r = a.getBoundingClientRect();
    const w = 320;
    card.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left))}px`;
    card.style.top = `${r.bottom + 8 + 120 > innerHeight ? r.top - 8 - card.offsetHeight : r.bottom + 8}px`;
    requestAnimationFrame(() => card.classList.add("on"));
  });
  document.addEventListener("pointerout", (e) => {
    if (!(e.target as Element).closest("a.term")) return;
    hideT = window.setTimeout(() => card.classList.remove("on"), 80);
  });
};

// ── lessons: progress bar, scrollspy, auto-complete ───────────────────────
const lessonEnhance = () => {
  const article = $<HTMLElement>("[data-lesson-id]");
  if (!article) return;
  const bar = $("[data-progress]");
  const id = article.dataset.lessonId!;
  let done = progress().has(id);
  const onScroll = () => {
    const r = article.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
    if (bar) bar.style.width = `${p * 100}%`;
    if (!done && p > 0.92) {
      done = true;
      complete(id);
      toast("✓ Lesson complete");
    }
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const links = $$<HTMLAnchorElement>(".toc a");
  const heads = $$<HTMLElement>("h2[id], h3[id]", article);
  let raf = 0;
  const spy = () => {
    raf = 0;
    let cur: HTMLElement | undefined;
    for (const h of heads) {
      if (h.getBoundingClientRect().top < 160) cur = h;
      else break;
    }
    for (const l of links) l.classList.toggle("on", !!cur && l.hash.slice(1) === cur.id);
  };
  addEventListener("scroll", () => (raf ||= requestAnimationFrame(spy)), { passive: true });
  spy();
};

// ── glossary filter ───────────────────────────────────────────────────────
const glossaryFilter = () => {
  const input = $<HTMLInputElement>("[data-gloss-filter]");
  if (!input) return;
  const cards = $$("[data-term-card]");
  const count = $("[data-gloss-count]");
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    let n = 0;
    for (const c of cards) {
      const show = !q || c.dataset.termCard!.includes(q);
      c.hidden = !show;
      n += show ? 1 : 0;
    }
    if (count) count.textContent = `${n} terms`;
  });
};

// ── saved page ────────────────────────────────────────────────────────────
const savedPage = () => {
  const list = $("[data-saved-list]");
  if (!list) return;
  const render = () => {
    const s = Object.values(saves()).sort((a, b) => b.at - a.at);
    const acts = $("[data-saved-actions]");
    if (acts) acts.hidden = !s.length;
    list.innerHTML = s.length
      ? s
          .map(
            (x) =>
              `<li class="row" data-id="${escapeHtml(x.id)}" data-url="${escapeHtml(x.url)}" data-href="${escapeHtml(x.href)}"><div><h2><a href="${escapeHtml(x.href)}">${escapeHtml(x.title)}</a></h2><div class="meta"><span>Saved ${new Date(x.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span></div></div><div class="acts"><button class="save" type="button" data-save="${escapeHtml(x.id)}" aria-pressed="true" aria-label="Unsave">${icon("bookmark")}</button></div></li>`,
          )
          .join("")
      : `<li class="empty">Your bench is empty. Press <kbd>s</kbd> on anything in the feed to save it here.</li>`;
  };
  render();
  $("[data-export-saved]")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(Object.values(saves()), null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "swfactory-saved.json" });
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("[data-clear-saved]")?.addEventListener("click", () => {
    if (confirm("Clear everything on your bench?")) (store.set("saved", {}), render());
  });
  addEventListener("storage", render);
};

// ── reels ─────────────────────────────────────────────────────────────────
const reels = () => {
  const root = $("[data-reels]");
  if (!root) return;
  const cards = $$(".reel", root);
  const dots = $$(".reel-count i");
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries)
        if (en.isIntersecting) {
          cur = cards.indexOf(en.target as HTMLElement);
          dots.forEach((d, i) => d.classList.toggle("on", i === cur % Math.max(1, dots.length)));
          history.replaceState(null, "", `#${cur + 1}`);
        }
    },
    { root, threshold: 0.6 },
  );
  cards.forEach((c) => io.observe(c));
  const start = Number(location.hash.slice(1)) - 1;
  if (start > 0) cards[start]?.scrollIntoView();
  else cur = 0;
  root.focus({ preventScroll: true });
  // double-tap / double-click to save (with a burst)
  let lastTap = 0;
  root.addEventListener("pointerup", (e) => {
    const card = (e.target as Element).closest<HTMLElement>(".reel");
    if (!card || (e.target as Element).closest("a, button")) return;
    const now = Date.now();
    if (now - lastTap < 320) {
      if (!saves()[card.dataset.id!]) toggleSave(card.dataset.id!, card);
      const b = Object.assign(document.createElement("div"), { className: "burst", innerHTML: icon("bookmark", 72) });
      b.style.left = `${e.clientX}px`;
      b.style.top = `${e.clientY}px`;
      b.querySelector("svg")?.setAttribute("fill", "currentColor");
      document.body.append(b);
      setTimeout(() => b.remove(), 700);
      lastTap = 0;
    } else lastTap = now;
  });
};

// ── range inputs: paint the filled part of the track ─────────────────────
const fillRange = (r: HTMLInputElement) => {
  const min = Number(r.min || 0);
  const max = Number(r.max || 100);
  r.style.setProperty("--fill", `${((Number(r.value) - min) / (max - min || 1)) * 100}%`);
};
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.type === "range") fillRange(t);
});
// Simulators re-render their controls; batch the refill into one frame.
let fillRaf = 0;
new MutationObserver(() => {
  fillRaf ||= requestAnimationFrame(() => {
    fillRaf = 0;
    $$<HTMLInputElement>('input[type="range"]').forEach(fillRange);
  });
}).observe(document.body, { childList: true, subtree: true });

// ── lazy islands ──────────────────────────────────────────────────────────
const islands = () => {
  const widgets = $$("[data-widget]");
  const sims = $$("[data-sim]");
  if (widgets.length) {
    const io = new IntersectionObserver(
      (entries, obs) => {
        for (const en of entries)
          if (en.isIntersecting) {
            obs.unobserve(en.target);
            void import("./widgets.ts").then((m) => m.mount(en.target as HTMLElement));
          }
      },
      { rootMargin: "300px" },
    );
    widgets.forEach((w) => io.observe(w));
  }
  for (const s of sims) {
    if (s.dataset.sim === "harness") void import("./sim-harness.ts").then((m) => m.mount(s));
    if (s.dataset.sim === "factory") void import("./sim-factory.ts").then((m) => m.mount(s));
  }
};

// ── boot ──────────────────────────────────────────────────────────────────
const boot = () => {
  paintSaves();
  paintProgress();
  hovercards();
  lessonEnhance();
  glossaryFilter();
  savedPage();
  reels();
  islands();
  mountSocial({ store, toast, isSaved: (id) => !!saves()[id], toggleSave });
  document.addEventListener("keydown", onKey);
  document.addEventListener("click", (e) => {
    const t = e.target as Element;
    const save = t.closest<HTMLElement>("[data-save]");
    if (save) return (e.preventDefault(), toggleSave(save.dataset.save!, save));
    const share = t.closest<HTMLElement>("[data-share]");
    if (share) return void copy(location.origin + share.dataset.share!, "Link copied");
    const cp = t.closest<HTMLElement>("[data-copy]");
    if (cp) return void copy(cp.closest("figure")?.querySelector("pre")?.textContent ?? "", "Code copied");
    const cpt = t.closest<HTMLElement>("[data-copy-text]");
    if (cpt) return void copy(cpt.dataset.copyText!, "Copied");
    if (t.closest("[data-palette]")) return void openPalette();
    if (t.closest("[data-theme-toggle]")) return toggleTheme();
    const done = t.closest<HTMLElement>("[data-complete]");
    if (done) {
      const id = done.dataset.complete!;
      const on = !progress().has(id);
      complete(id, on);
      toast(on ? "✓ Marked complete" : "Marked incomplete");
    }
    const row = t.closest<HTMLElement>(".row, .post");
    if (row) cur = rows().indexOf(row);
  });
  addEventListener("storage", () => (paintSaves(), paintProgress()));
  // Console easter egg for the curious.
  console.log("%c▚ swfactory", "font:700 16px ui-monospace;color:#ffb020", "\nOpen API: /api/items.json · /llms.txt · curl swfactory.xyz");
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

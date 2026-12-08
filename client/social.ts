/* Timeline behaviour: carousels, post taps, follows and the stories viewer. Progressive: every
   piece here enhances markup that already works without JavaScript. */
import { icon } from "../src/lib/icons.ts";
import { storyProps, track } from "./track.ts";

const track_ = track;

export interface Deps {
  store: { get<T>(k: string, d: T): T; set(k: string, v: unknown): void };
  toast: (msg: string) => void;
  isSaved: (id: string) => boolean;
  toggleSave: (id: string, ctx?: Element | null) => void;
}

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T & Element>(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── carousels ─────────────────────────────────────────────────────────────
const index = (track: HTMLElement) => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));

/** Move a carousel by `d` slides; returns false at either end so keys can fall through. */
export const step = (car: Element, d: number) => {
  const track = $(".car-track", car);
  if (!track) return false;
  const to = index(track) + d;
  if (to < 0 || to >= track.children.length) return false;
  track.scrollTo({ left: to * track.clientWidth, behavior: reduced() ? "auto" : "smooth" });
  return true;
};

const carousels = () => {
  for (const car of $$("[data-car]")) {
    const track = $(".car-track", car)!;
    const n = track.children.length;
    const dots = $$(".car-dots i", car.closest(".post") ?? car);
    const prev = $<HTMLButtonElement>(".car-nav.prev", car)!;
    const next = $<HTMLButtonElement>(".car-nav.next", car)!;
    let raf = 0;
    let furthest = 0;
    const paint = () => {
      raf = 0;
      const k = index(track);
      if (k > furthest) {
        furthest = k;
        track_("carousel_slide", { ...storyProps(car), slide: k + 1, of: n, last: k === n - 1 });
      }
      dots.forEach((d, j) => d.classList.toggle("on", j === k));
      prev.disabled = k === 0;
      next.disabled = k === n - 1;
    };
    track.addEventListener("scroll", () => (raf ||= requestAnimationFrame(paint)), { passive: true });
    prev.addEventListener("click", () => step(car, -1));
    next.addEventListener("click", () => step(car, 1));
    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        step(car, e.key === "ArrowRight" ? 1 : -1);
      }
    });
    paint();
  }
};

// ── posts: tap to open, double-tap a carousel to save ─────────────────────
const burst = (x: number, y: number) => {
  const b = Object.assign(document.createElement("div"), { className: "burst", innerHTML: icon("bookmark", 72) });
  b.style.left = `${x}px`;
  b.style.top = `${y}px`;
  b.querySelector("svg")?.setAttribute("fill", "currentColor");
  document.body.append(b);
  setTimeout(() => b.remove(), 700);
};

const posts = (d: Deps) => {
  document.addEventListener("click", (e) => {
    const t = e.target as Element;
    const p = t.closest<HTMLElement>(".post:not(.detail)");
    if (!p || e.defaultPrevented || t.closest("a, button, input, summary, .car, label") || getSelection()?.toString()) return;
    if (e.metaKey || e.ctrlKey) window.open(p.dataset.href, "_blank");
    else location.href = p.dataset.href!;
  });
  let last = 0;
  document.addEventListener("pointerup", (e) => {
    const t = e.target as Element;
    const car = t.closest(".car");
    const p = car?.closest<HTMLElement>(".post");
    if (!car || !p || t.closest("a, button")) return;
    const now = Date.now();
    if (now - last < 320) {
      if (!d.isSaved(p.dataset.id!)) d.toggleSave(p.dataset.id!, p);
      burst(e.clientX, e.clientY);
      last = 0;
    } else last = now;
  });
  // The story page's back arrow returns to where you were in the timeline.
  for (const a of $$<HTMLAnchorElement>("[data-back]"))
    a.addEventListener("click", (e) => {
      try {
        if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
          e.preventDefault();
          history.back();
        }
      } catch {}
    });
};

// ── follows ───────────────────────────────────────────────────────────────
const followingHref = (list: string[]) => (list.length ? `/?following=1&${list.map((s) => `src=${encodeURIComponent(s)}`).join("&")}` : "/?following=1");

const follows = (d: Deps) => {
  const get = () => d.store.get<string[]>("follows", []);
  const paint = () => {
    const list = get();
    for (const b of $$<HTMLButtonElement>("[data-follow]")) b.setAttribute("aria-pressed", String(list.includes(b.dataset.follow!)));
    for (const a of $$<HTMLAnchorElement>("[data-following-tab]")) a.href = followingHref(list);
  };
  document.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("[data-follow]");
    if (!b) return;
    e.preventDefault();
    const key = b.dataset.follow!;
    const list = get();
    const on = !list.includes(key);
    d.store.set("follows", on ? [...list, key] : list.filter((s) => s !== key));
    d.toast(on ? `Following ${key}` : `Unfollowed ${key}`);
    track(on ? "source_followed" : "source_unfollowed", { source: key });
    paint();
  });
  addEventListener("storage", paint);
  paint();
  // Opened Following before the tab knew your follows: load them now.
  const sp = new URLSearchParams(location.search);
  if (sp.get("following") && !sp.getAll("src").length && get().length) location.replace(followingHref(get()));
};

// ── stories ───────────────────────────────────────────────────────────────
interface StoryItem {
  id: string;
  t: string;
  h: string;
  u: string;
  k: string;
  a: string;
  pic: string | null;
  fig: boolean;
  art: string;
  bg: string;
  ink: string;
  topic: string;
  hook: string | null;
  x: string;
}
interface Group {
  name: string;
  handle: string;
  av: string | null;
  ini: string;
  hue: number;
  sq: boolean;
  items: StoryItem[];
}

const DURATION = 6500;

const stories = (d: Deps) => {
  const data = $("#stories-data");
  if (!data) return;
  let groups: Group[];
  try {
    groups = JSON.parse(data.textContent ?? "[]") as Group[];
  } catch {
    return;
  }
  const seen = () => new Set(d.store.get<string[]>("seen-stories", []));
  const markSeen = (id: string) => {
    const s = d.store.get<string[]>("seen-stories", []);
    if (!s.includes(id)) d.store.set("seen-stories", [...s, id].slice(-600));
  };
  const paintRings = () => {
    const s = seen();
    for (const b of $$<HTMLButtonElement>(".story")) b.classList.toggle("seen", (b.dataset.ids ?? "").split(" ").every((id) => s.has(id)));
  };
  paintRings();

  let root: HTMLElement | null = null;
  let g = 0;
  let k = 0;
  let timer = 0;
  let started = 0;
  let left = DURATION;
  let paused = false;

  const av = (gr: Group) =>
    `<span class="av${gr.sq ? " sq" : ""}" style="--s:32px;--h:${gr.hue}"><span class="mono">${esc(gr.ini)}</span>${gr.av ? `<img src="${esc(gr.av)}" width="32" height="32" alt="" onerror="this.remove()">` : ""}</span>`;

  const render = () => {
    const gr = groups[g]!;
    const it = gr.items[k]!;
    markSeen(it.id);
    const media = it.pic
      ? `<div class="sv-media pic${it.fig ? " fig" : ""}"><img class="sv-blur" src="${esc(it.pic)}" alt=""><img class="sv-fg" src="${esc(it.pic)}" alt=""></div>`
      : `<div class="sv-media art"><img src="${esc(it.art)}" alt=""></div>`;
    root!.innerHTML = `<div class="sv-card" style="--c-bg:${esc(it.bg)};--c-art:${esc(it.ink)}" role="dialog" aria-modal="true" aria-label="${esc(gr.name)} stories">
      <div class="sv-bars">${gr.items.map((_, j) => `<i class="${j < k ? "done" : j === k ? "now" : ""}" style="--d:${DURATION}ms"><b></b></i>`).join("")}</div>
      <div class="sv-head">${av(gr)}<span>${esc(gr.name)} <small>${esc(it.a)}</small></span><span class="sp"></span><button class="sv-x" type="button" aria-label="Close stories">${icon("close", 22)}</button></div>
      ${media}
      <div class="sv-text">
        <span class="pill" style="justify-self:start"><i></i>${esc(it.topic)} · ${esc(it.k)}</span>
        ${it.hook ? `<p class="sv-hook">${esc(it.hook)}</p>` : ""}
        <p class="sv-title">${esc(it.t)}</p>
        ${!it.hook && it.x ? `<p class="sv-x2">${esc(it.x)}</p>` : ""}
        <div class="sv-btns"><a href="${esc(it.h)}">${it.hook ? "See the carousel" : "Open the story"}</a><a href="${esc(it.u)}" target="_blank" rel="noopener">Source ${icon("external", 14)}</a></div>
      </div>
      <button class="sv-tap prev" type="button" aria-label="Previous story"></button>
      <button class="sv-tap next" type="button" aria-label="Next story"></button>
    </div>
    <button class="sv-side prev" type="button" aria-label="Previous">${icon("chevronLeft", 20)}</button>
    <button class="sv-side next" type="button" aria-label="Next">${icon("chevronRight", 20)}</button>`;
    // Preload the next picture.
    const nx = gr.items[k + 1] ?? groups[g + 1]?.items[0];
    if (nx) new Image().src = nx.pic ?? nx.art;
    left = DURATION;
    paused = false;
    root!.classList.remove("paused");
    run();
  };

  const run = () => {
    clearTimeout(timer);
    started = Date.now();
    timer = window.setTimeout(() => move(1), left);
  };
  const pause = (on: boolean) => {
    if (!root || on === paused) return;
    paused = on;
    root.classList.toggle("paused", on);
    if (on) {
      clearTimeout(timer);
      left -= Date.now() - started;
    } else run();
  };

  const move = (dir: number) => {
    const gr = groups[g]!;
    if (dir > 0 && k < gr.items.length - 1) k++;
    else if (dir > 0) {
      if (g >= groups.length - 1) return close();
      g++;
      k = 0;
    } else if (k > 0) k--;
    else if (g > 0) {
      g--;
      k = 0;
    }
    render();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") move(1);
    else if (e.key === "ArrowLeft") move(-1);
    else if (e.key === " ") pause(!paused);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  let pushed = false;
  const open = (gi: number) => {
    g = gi;
    const s = seen();
    const first = groups[g]!.items.findIndex((i) => !s.has(i.id));
    k = first < 0 ? 0 : first;
    track("stories_opened", { source: groups[g]!.name, position: g + 1 });
    root = Object.assign(document.createElement("div"), { className: "sv" });
    document.body.append(root);
    document.documentElement.style.overflow = "hidden";
    let downAt = 0;
    let downY = 0;
    let hold = 0;
    root.addEventListener("pointerdown", (e) => {
      if ((e.target as Element).closest("a, .sv-x, .sv-side")) return;
      downAt = Date.now();
      downY = e.clientY;
      hold = window.setTimeout(() => pause(true), 180);
    });
    root.addEventListener("pointerup", (e) => {
      clearTimeout(hold);
      const t = e.target as Element;
      if (!downAt) return;
      const held = Date.now() - downAt;
      downAt = 0;
      if (e.clientY - downY > 90) return close();
      if (paused) return pause(false);
      if (held > 400) return;
      if (t.closest(".sv-tap.prev, .sv-side.prev")) move(-1);
      else if (t.closest(".sv-tap.next, .sv-side.next")) move(1);
    });
    root.addEventListener("click", (e) => {
      const t = e.target as Element;
      if (t.closest(".sv-x")) close();
      else if (t.closest(".sv-side.prev")) move(-1);
      else if (t.closest(".sv-side.next")) move(1);
      else if (t === root) close();
    });
    document.addEventListener("keydown", onKey, true);
    history.pushState({ sv: 1 }, "", "#stories");
    pushed = true;
    render();
  };

  const close = () => {
    if (!root) return;
    clearTimeout(timer);
    root.remove();
    root = null;
    document.documentElement.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    paintRings();
    if (pushed) {
      pushed = false;
      history.back();
    }
  };
  addEventListener("popstate", () => {
    if (root) {
      pushed = false;
      close();
    }
  });
  document.addEventListener("visibilitychange", () => pause(document.hidden));

  document.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>(".story");
    if (b) open(Number(b.dataset.story));
  });
};

export const mount = (d: Deps) => {
  carousels();
  posts(d);
  follows(d);
  stories(d);
};

import { glossary } from "../content/glossary.ts";
import { tracks, type Lesson, type Track } from "../content/tracks.ts";
import type { Ranked } from "../db/items.ts";
import { KINDS, TOPICS, type Item, type Kind } from "../domain/model.ts";
import { html, raw, type Raw } from "../lib/html.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { renderMarkdown } from "../lib/md.ts";
import { imgUrl } from "../img.ts";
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
const domain = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const longDate = (t: number) => new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
export const itemHref = (id: string) => `/i/${encodeURIComponent(id)}`;
const vt = (id: string) => `t${id.replace(/[^a-z0-9]/gi, "").slice(-24)}`;

// ── pictures ─────────────────────────────────────────────────────────────
/** Shown pictures: paper figures and publisher previews. Marks are source logos, not pictures. */
const hasPic = (i: Item) => i.image?.kind === "figure" || i.image?.kind === "og";
/** `<img>` for an item's picture; `sizes` is the CSS width it renders at. */
const picImg = (i: Item, sizes: string, widths: Array<240 | 480 | 960 | 1200>, opts: { eager?: boolean; alt?: string } = {}) =>
  html`<img src="${imgUrl(i, widths[widths.length - 1]!)}" srcset="${widths.map((w) => `${imgUrl(i, w)} ${w}w`).join(", ")}" sizes="${sizes}" width="16" height="9" alt="${opts.alt ?? ""}"${raw(opts.eager ? ' fetchpriority="high"' : ' loading="lazy"')} decoding="async">`;
const mark = (i: Item) => (i.image?.kind === "mark" ? html`<img class="src-mark" src="${imgUrl(i, 96)}" width="16" height="16" alt="" loading="lazy" decoding="async">` : "");
/** "CC BY 4.0" → its deed. */
const licenseHref = (credit: string) => {
  const m = /CC (BY(?:-NC)?(?:-SA)?|0)\s*([\d.]+)?/.exec(credit);
  if (!m) return null;
  return m[1] === "0" ? "https://creativecommons.org/publicdomain/zero/1.0/" : `https://creativecommons.org/licenses/${m[1]!.toLowerCase()}/${m[2] ?? "4.0"}/`;
};
const credit = (c: string) => {
  const href = licenseHref(c);
  const lic = /CC (?:BY(?:-NC)?(?:-SA)?|0)(?:\s*[\d.]+)?/.exec(c)?.[0];
  return href && lic ? html`${c.slice(0, c.indexOf(lic))}<a href="${href}" rel="license noopener" target="_blank">${lic}</a>` : c;
};
const I = (name: IconName, size = 16) => raw(icon(name, size));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Bot accounts (github-actions[bot]) are not authors. */
const human = (a: string | null | undefined) => (a && !/(\[bot\]|-bot)$/i.test(a) ? a : null);
/** Curly quotes and apostrophes for display text. */
export const Q = (s: string) =>
  s
    .replace(/(^|[\s([{\u2014-])'/g, "$1\u2018")
    .replace(/'/g, "\u2019")
    .replace(/(^|[\s([{\u2014-])"/g, "$1\u201c")
    .replace(/"/g, "\u201d");

const KIND_ICON: Record<Kind, IconName> = { paper: "paper", release: "release", discussion: "thread", post: "post" };
const kindName = (k: Kind) => KINDS.find((x) => x.id === k)!.label.replace(/s$/, "");
const kindLabel = (k: Kind) => html`<span class="kind">${I(KIND_ICON[k], 14)}${kindName(k)}</span>`;
// Community sources (Hacker News, Lobsters) name the article's site; the discussion link credits them.
const sourceOf = (i: Item) => (i.kind === "discussion" ? domain(i.url) || i.source : i.source);
/** Lobsters' feed carries no comment count, so its link just says where the discussion is. */
const discussLabel = (i: Item) => (i.comments == null ? (i.source === "Lobsters" ? "Lobsters discussion" : "Discussion") : plural(i.comments, "comment"));

export const tagLink = (tag: string, href?: string, current = false) =>
  html`<a class="tag" href="${href ?? `/?tag=${tag}`}"${raw(current ? ' aria-current="true"' : "")}>#${tag}</a>`;

const saveButton = (id: string) =>
  html`<button class="save" type="button" data-save="${id}" aria-pressed="false" aria-label="Save" title="Save (s)">${I("bookmark")}</button>`;

// ── feed ─────────────────────────────────────────────────────────────────
export const feedRow = (i: Ranked, now = Date.now()) => html`<li class="row${hasPic(i) ? ` has-pic` : ""}" data-id="${i.id}" data-url="${i.url}" data-href="${itemHref(i.id)}">
  <div>
    <h2><a href="${itemHref(i.id)}" style="view-transition-name:${vt(i.id)}">${Q(i.title)}</a></h2>
    <div class="meta">
      ${kindLabel(i.kind)}
      <span class="src">${mark(i)}${sourceOf(i)}</span>
      <time datetime="${new Date(i.publishedAt).toISOString()}" title="${new Date(i.publishedAt).toUTCString()}">${ago(i.publishedAt, now)} ago</time>
      ${i.discussUrl ? html`<a href="${i.discussUrl}" rel="noopener" target="_blank">${discussLabel(i)}</a>` : ""}
    </div>
    ${i.summary ? html`<p class="tl">${Q(i.summary)}</p>` : ""}
  </div>
  ${hasPic(i) ? html`<a class="pic ${i.image!.kind}" href="${itemHref(i.id)}" tabindex="-1" aria-hidden="true">${picImg(i, "(max-width: 560px) 104px, 136px", [240, 480])}</a>` : ""}
  <div class="acts">${saveButton(i.id)}</div>
</li>`;

export interface HomeData {
  items: Ranked[];
  /** Recent paper figures for the shelf (default view only). */
  figures?: Ranked[];
  stats: { kinds: Partial<Record<Kind, number>>; tags: Array<{ tag: string; n: number }>; week: number; lastIngest: number | null };
  q: { kind?: Kind | undefined; tag?: string | undefined; sort: "hot" | "new"; view: "list" | "cards" };
}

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
const cur = (on: boolean) => raw(on ? ' aria-current="true"' : "");
const lessonCount = () => tracks.reduce((a, t) => a + t.lessons.length, 0);

const shelf = (figs: Ranked[]) => html`<section class="shelf" aria-labelledby="shelf-h">
  <div class="shelf-h"><h2 id="shelf-h">Figures from the papers</h2><a href="/reels?kind=paper&start=${encodeURIComponent(figs[0]!.id)}">Play as stories ${I("arrowRight", 14)}</a></div>
  <div class="shelf-row">${figs.map(
    (f) => html`<a href="/reels?kind=paper&start=${encodeURIComponent(f.id)}" title="${f.title}">
      <span class="pic figure">${picImg(f, "212px", [240, 480])}</span>
      <b>${Q(f.title)}</b><small>${human(f.author) ?? "arXiv"} · ${ago(f.publishedAt)} ago</small></a>`,
  )}</div>
</section>`;

export const home = (d: HomeData) => {
  const total = Object.values(d.stats.kinds).reduce((a, b) => a + (b ?? 0), 0);
  const now = Date.now();
  return html`<div class="wrap">
  <section class="hero">
    <p class="live"><span class="dot"></span>${d.stats.lastIngest ? `Updated ${ago(d.stats.lastIngest)} ago` : "Seeded"}<span class="sep">·</span>${d.stats.week} new this week<span class="sep">·</span>${lessonCount()} lessons</p>
    <h1>The software factory, <span class="nb">shipped daily.</span></h1>
    <p class="lede">Papers, releases, threads and field notes on <strong>harness engineering</strong>: the loops, tools, context, sandboxes and evals that turn models into teams. Plus lessons you can take apart.</p>
  </section>

  <nav class="filters" aria-label="Feed filters">
    <div class="tabs">
      <a href="${qs(d.q, { kind: undefined })}"${cur(!d.q.kind)}>All <span class="n">${total}</span></a>
      ${KINDS.filter((k) => (d.stats.kinds[k.id] ?? 0) > 0 || d.q.kind === k.id).map((k) => html`<a href="${qs(d.q, { kind: k.id })}"${cur(d.q.kind === k.id)}>${k.label} <span class="n">${d.stats.kinds[k.id] ?? 0}</span></a>`)}
    </div>
    <div class="filters-end">
      <div class="seg" aria-label="Sort">
        <a href="${qs(d.q, { sort: "hot" })}"${cur(d.q.sort === "hot")}>Top</a>
        <a href="${qs(d.q, { sort: "new" })}"${cur(d.q.sort === "new")}>Latest</a>
      </div>
      <div class="seg" aria-label="View">
        <a class="ico" href="${qs(d.q, { view: "list" })}"${cur(d.q.view === "list")} title="List" aria-label="List view">${I("list", 15)}</a>
        <a class="ico" href="${qs(d.q, { view: "cards" })}"${cur(d.q.view === "cards")} title="Cards" aria-label="Card view">${I("grid", 15)}</a>
        <a class="ico" href="/reels${d.q.tag ? `?tag=${d.q.tag}` : ""}" title="Reels (r)" aria-label="Reels">${I("reels", 15)}</a>
      </div>
    </div>
  </nav>
  <div class="topics" aria-label="Topics"><span class="label">Topics</span>${TOPICS.filter((t) => d.stats.tags.some((x) => x.tag === t.id)).map((t) =>
    html`<a class="topic" href="${qs(d.q, { tag: d.q.tag === t.id ? undefined : t.id })}"${raw(d.q.tag === t.id ? ' aria-current="true"' : "")}>${t.label}</a>`,
  )}</div>

  <div class="cols">
    <section aria-label="Feed">
      ${d.figures && d.figures.length >= 3 ? shelf(d.figures) : ""}
      ${d.items.length
        ? html`<ol class="feed${d.q.view === "cards" ? " cards" : ""}" data-feed>${d.items.map((i) => feedRow(i, now))}</ol>`
        : html`<p class="empty">Nothing on this line yet. <a href="/">Clear filters</a></p>`}
    </section>
    <aside class="rail">
      <section>
        <div class="section-h">Learn the craft <a href="/learn">All tracks</a></div>
        <div class="rail-list">${tracks.map(
          (t) => html`<a class="rail-item" href="/learn/${t.slug}/${t.lessons[0]!.slug}" data-track="${t.slug}" data-total="${t.lessons.length}">
            <span class="ring" data-n="0/${t.lessons.length}"></span><div><b>${t.title}</b><span>${t.lessons.length} lessons · ${t.lessons.reduce((a, l) => a + l.minutes, 0)} min</span></div></a>`,
        )}</div>
      </section>
      <section>
        <div class="section-h">The lab <a href="/lab">Open</a></div>
        <div class="rail-list">
          <a class="rail-item" href="/lab/harness"><span class="glyph">${I("step")}</span><div><b>Harness simulator</b><span>A toy model of tools, context and verifiers, 500 runs at a time.</span></div></a>
          <a class="rail-item" href="/lab/factory"><span class="glyph">${I("status")}</span><div><b>Factory floor</b><span>Staff a live pipeline and find the real bottleneck.</span></div></a>
        </div>
      </section>
      <section>
        <div class="section-h">Keyboard</div>
        <div class="kbd-list">
          <kbd>j</kbd><span>Next item, <kbd>k</kbd> previous</span>
          <kbd>o</kbd><span>Open source, <kbd>⏎</kbd> details</span>
          <kbd>s</kbd><span>Save to your bench</span>
          <kbd>/</kbd><span>Search everything</span>
          <kbd>r</kbd><span>Reels mode</span>
          <kbd>?</kbd><span>All shortcuts</span>
        </div>
      </section>
    </aside>
  </div>
</div>`;
};

// ── reels ────────────────────────────────────────────────────────────────
export const reels = (items: Ranked[]) => html`<div class="reels" data-reels tabindex="-1">
  ${items.map(
    (i, n) => html`<section class="reel${hasPic(i) ? " has-pic" : ""}" data-id="${i.id}" data-url="${i.url}" data-href="${itemHref(i.id)}" data-title="${i.title}" aria-label="${n + 1} of ${items.length}">
    <div class="reel-card">
      <article class="reel-body">
        ${hasPic(i) ? html`<a class="reel-pic ${i.image!.kind}" href="${itemHref(i.id)}" tabindex="-1" aria-hidden="true">${picImg(i, "(max-width: 820px) calc(100vw - 40px), 700px", [480, 960], { eager: n < 2 })}</a>` : ""}
        <div class="reel-kind">${I(KIND_ICON[i.kind], 15)}<b>${kindName(i.kind)}</b><span class="src">${mark(i)}${sourceOf(i)} · ${ago(i.publishedAt)} ago</span></div>
        <h2><a href="${itemHref(i.id)}">${Q(i.title)}</a></h2>
        <p class="sum">${Q(i.summary || "No abstract yet. Open the source to read more.")}</p>
        <div class="foot">${i.tags.length ? html`<span class="tags">${i.tags.slice(0, 4).map((t) => tagLink(t, `/reels?tag=${t}`))}</span>` : ""}${human(i.author) ? html`<span>${human(i.author)}</span>` : ""}</div>
      </article>
      <div class="reel-rail">
        <div><button type="button" data-save="${i.id}" aria-pressed="false" aria-label="Save">${I("bookmark", 19)}</button><small>Save</small></div>
        <div><a href="${i.url}" target="_blank" rel="noopener" aria-label="Open source">${I("external", 19)}</a><small>Open</small></div>
        <div><button type="button" data-share="${itemHref(i.id)}" aria-label="Copy link">${I("link", 19)}</button><small>Share</small></div>
        ${i.discussUrl ? html`<div><a href="${i.discussUrl}" target="_blank" rel="noopener" aria-label="Discussion">${I("thread", 19)}</a><small>${i.comments ?? ""}</small></div>` : ""}
      </div>
    </div>
  </section>`,
  )}
</div>
<div class="reel-count" aria-hidden="true">${items.slice(0, 24).map((_, n) => html`<i class="${n === 0 ? "on" : ""}"></i>`)}</div>
<div class="reel-hint"><kbd>j</kbd><kbd>k</kbd> Move<span class="sep"></span><kbd>s</kbd> Save<span class="sep"></span><kbd>o</kbd> Open<span class="sep touch"></span><span class="touch">Double-tap to save</span><span class="sep"></span><kbd>esc</kbd> Exit</div>`;

// ── item ─────────────────────────────────────────────────────────────────
const bibtex = (i: Item) => {
  const id = i.id.replace(/^arxiv:/, "");
  const year = new Date(i.publishedAt).getUTCFullYear();
  const key = `${(i.author ?? "anon").split(/[ ,]/)[0]!.toLowerCase()}${year}${id.replace(/\D/g, "").slice(-4)}`;
  return `@misc{${key},\n  title  = {${i.title}},\n  author = {${i.author ?? ""}},\n  year   = {${year}},\n  eprint = {${id}},\n  archivePrefix = {arXiv},\n  url    = {${i.url}}\n}`;
};

const itemPic = (i: Item) => {
  const p = i.image!;
  return html`<figure class="item-pic ${p.kind}">
      ${p.kind === "og"
        ? html`<a class="frame" href="${i.url}" target="_blank" rel="noopener">${picImg(i, "(max-width: 560px) calc(100vw - 40px), 480px", [480, 960], { eager: true })}</a>`
        : html`<div class="frame">${picImg(i, "(max-width: 820px) calc(100vw - 40px), 760px", [480, 960, 1200], { eager: true, alt: p.caption ?? "" })}</div>`}
      <figcaption>${p.kind === "figure"
        ? html`${p.caption ? html`<span class="cap">${p.caption}</span>` : ""}<span class="credit">${p.credit ? credit(p.credit) : "From the paper"}</span>`
        : html`<span class="credit">Preview from <a href="${i.url}" target="_blank" rel="noopener">${domain(i.url)}</a></span>`}</figcaption>
    </figure>`;
};

export const itemPage = (i: Ranked, related: Ranked[]) => {
  const isPaper = i.id.startsWith("arxiv:");
  const ax = i.id.replace(/^arxiv:/, "");
  return html`<div class="wrap item-cols">
  <div class="item-main">
  <article class="item-h">
    <div class="eyebrow">${kindLabel(i.kind)}<span class="sep">·</span><span>${i.source}</span><span class="sep">·</span><time datetime="${new Date(i.publishedAt).toISOString()}">${longDate(i.publishedAt)}</time></div>
    <h1 style="view-transition-name:${vt(i.id)}">${Q(i.title)}</h1>
    ${human(i.author) ? html`<p class="byline">${human(i.author)}</p>` : ""}
    ${hasPic(i) ? itemPic(i) : ""}
    ${i.summary ? html`<p class="abstract">${Q(i.summary)}</p>` : ""}
    ${i.dead ? html`<p class="gone" role="note">${I("alert", 15)}<span>This page was gone the last two times we checked, so the story is no longer in the feed. The Internet Archive may have a copy.</span></p>` : ""}
    <div class="btns">
      ${i.dead
        ? html`<a class="btn pri" href="https://web.archive.org/web/${i.url}" target="_blank" rel="noopener">Archived copy ${I("external", 15)}</a><a class="btn" href="${i.url}" target="_blank" rel="noopener">Original link</a>`
        : html`<a class="btn pri" href="${i.url}" target="_blank" rel="noopener">Open source ${I("external", 15)}</a>`}
      ${isPaper ? html`<a class="btn" href="https://arxiv.org/pdf/${ax}" target="_blank" rel="noopener">PDF</a><a class="btn" href="https://alphaxiv.org/abs/${ax}" target="_blank" rel="noopener">Discuss on alphaXiv</a>` : ""}
      ${i.discussUrl ? html`<a class="btn" href="${i.discussUrl}" target="_blank" rel="noopener">${discussLabel(i)}</a>` : ""}
      <button class="btn" type="button" data-save="${i.id}" aria-pressed="false">${I("bookmark", 15)}Save</button>
      <button class="btn" type="button" data-share="${itemHref(i.id)}">${I("link", 15)}Copy link</button>
    </div>
  </article>
    <section class="item-rec">
      <div class="section-h">Record</div>
      <dl class="kv">
        <dt>ID</dt><dd><code>${i.id}</code></dd>
        <dt>Source</dt><dd><a href="${i.url}">${i.url}</a></dd>
        <dt>Topics</dt><dd class="tags">${i.tags.map((t) => tagLink(t))}</dd>
        <dt>Relevance</dt><dd>${i.relevance} <span class="muted">from keyword rules, titles weighted 1.5×</span></dd>
        ${i.points != null ? html`<dt>Engagement</dt><dd>${plural(i.points, "point")} · ${plural(i.comments ?? 0, "comment")}</dd>` : ""}
        <dt>JSON</dt><dd><a href="/api/items/${encodeURIComponent(i.id)}">/api/items/${encodeURIComponent(i.id)}</a></dd>
      </dl>
      ${isPaper ? html`<div class="cite"><div class="section-h">Cite</div><figure class="code"><figcaption><span>bibtex</span><button class="copy" data-copy type="button">Copy</button></figcaption><pre><code>${bibtex(i)}</code></pre></figure></div>` : ""}
    </section>
  </div>
  <aside class="item-aside">
      <div class="section-h">Related on the line</div>
      <div class="rail-list">${related.length
        ? related.map((r) => html`<a class="rail-item" style="grid-template-columns:minmax(0,1fr)" href="${itemHref(r.id)}"><div><b>${Q(r.title)}</b><span>${sourceOf(r)} · ${ago(r.publishedAt)} ago</span></div></a>`)
        : html`<p class="muted" style="padding:12px 0">Nothing related yet.</p>`}</div>
  </aside>
</div>`;
};

// ── learn ────────────────────────────────────────────────────────────────
export const learnIndex = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Curriculum</div><h1>Learn to build the harness.</h1>
  <p>Three tracks, twelve lessons, written for engineers who ship. Every lesson has real code and at least one thing you can drag, step through or break. Progress stays in your browser.</p></header>
  <div class="tracks">${tracks.map(
    (t, n) => html`<section class="track" id="${t.slug}" data-track="${t.slug}" data-total="${t.lessons.length}">
      <div class="track-n"><span class="ring" data-n="0/${t.lessons.length}"></span><span>Track ${n + 1} · ${t.lessons.reduce((a, l) => a + l.minutes, 0)} min</span></div>
      <h2>${Q(t.title)}</h2><p>${Q(t.tagline)}</p>
      <ol>${t.lessons.map((l) => html`<li><a href="/learn/${t.slug}/${l.slug}" data-lesson="${t.slug}/${l.slug}"><span>${Q(l.title)}</span><small>${l.minutes} min</small></a></li>`)}</ol>
    </section>`,
  )}</div>
</div>`;

const termFor = (slug: string) => glossary.find((g) => g.slug === slug);

export const widget = (name: string): string => {
  const titles: Record<string, string> = {
    "context-budget": "Context budget",
    "agent-loop": "Agent loop stepper",
    "pass-at-k": "pass@k and pass^k",
    "harness-sim": "Harness simulator",
    "factory-sim": "Factory floor",
  };
  if (name === "harness-sim" || name === "factory-sim") {
    const href = name === "harness-sim" ? "/lab/harness" : "/lab/factory";
    const blurb =
      name === "harness-sim"
        ? "Configure tools, context window, compaction and verifiers, then run hundreds of simulated episodes. A toy model with made-up rates: use it for intuition, not for numbers to quote."
        : "A live pipeline of spec, build, verify, review and ship. Add agents and reviewers and watch where the queue forms.";
    return html`<a class="widget" href="${href}"><div class="wh">${I("flask", 14)}<span>Lab</span><span class="sep">·</span><b>${titles[name]!}</b></div><p>${blurb}</p><span class="go">Open the simulator ${I("arrowRight", 15)}</span></a>`.value;
  }
  return html`<div class="widget" data-widget="${name}"><div class="wh">${I("sliders", 15)}<span>Interactive</span><span class="sep">·</span><b>${titles[name] ?? name}</b></div><noscript>This widget needs JavaScript.</noscript></div>`.value;
};

export const lessonPage = (t: Track, l: Lesson) => {
  const { html: body, headings } = renderMarkdown(l.body, { term: termFor, widget });
  const idx = t.lessons.indexOf(l);
  const prev = t.lessons[idx - 1];
  const next = t.lessons[idx + 1];
  const nextTrack = tracks[tracks.indexOf(t) + 1];
  const nextLink = next
    ? { href: `/learn/${t.slug}/${next.slug}`, label: "Next lesson", title: next.title }
    : nextTrack
      ? { href: `/learn/${nextTrack.slug}/${nextTrack.lessons[0]!.slug}`, label: "Next track", title: nextTrack.title }
      : { href: "/lab", label: "You finished the curriculum", title: "Go play in the lab" };
  return html`<div class="progress-bar" data-progress></div><div class="wrap lesson">
  <nav class="side" aria-label="${t.title}">
    <a href="/learn" class="back">${I("arrowLeft", 14)}All tracks</a>
    <a href="/learn#${t.slug}" class="back back-track">${I("arrowLeft", 14)}${Q(t.title)}</a>
    <h2>${Q(t.title)}</h2>
    <ol>${t.lessons.map((x) => html`<li><a href="/learn/${t.slug}/${x.slug}" data-lesson="${t.slug}/${x.slug}"${raw(x === l ? ' aria-current="page"' : "")}>${Q(x.title)}</a></li>`)}</ol>
  </nav>
  <article class="prose" data-lesson-id="${t.slug}/${l.slug}">
    <header class="lesson-h">
      <div class="eyebrow"><span>Lesson ${idx + 1} of ${t.lessons.length}</span><span class="sep">·</span><span>${l.minutes} min read</span><span class="sep">·</span><a class="quiet" href="/learn/${t.slug}/${l.slug}.md">View as Markdown</a></div>
      <h1>${Q(l.title)}</h1>
      <p class="lede">${Q(l.summary)}</p>
    </header>
    ${raw(body)}
    <footer class="lesson-foot">
      ${prev ? html`<a class="prev-link" href="/learn/${t.slug}/${prev.slug}">${I("arrowLeft", 15)}<span>${Q(prev.title)}</span></a>` : html`<span></span>`}
      <button class="btn" type="button" data-complete="${t.slug}/${l.slug}">${I("check", 15)}<span>Mark complete</span></button>
      <a class="next-card" href="${nextLink.href}" data-next><small>${nextLink.label}</small><b>${Q(nextLink.title)} →</b></a>
    </footer>
  </article>
  <nav class="toc" aria-label="On this page"><div class="section-h">On this page</div>
    ${headings.map((h) => html`<a href="#${h.id}" class="d${h.depth}">${h.text}</a>`)}
  </nav>
</div>`;
};

// ── glossary ─────────────────────────────────────────────────────────────
export const glossaryPage = () => {
  const sorted = [...glossary].sort((a, b) => a.term.localeCompare(b.term));
  return html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Reference</div><h1>Glossary</h1><p>${glossary.length} terms for the software factory. Hover any dotted term in a lesson to see its definition. Every entry has a stable anchor you can link to.</p></header>
  <div class="gloss-tools"><input class="input" type="search" placeholder="Filter terms" data-gloss-filter aria-label="Filter glossary"><span class="muted" data-gloss-count style="font-size:13px">${glossary.length} terms</span></div>
  <div class="gloss">${sorted.map(
    (g) => html`<article class="term-card" id="${g.slug}" data-term-card="${(g.term + " " + g.short + " " + g.slug).toLowerCase()}">
      <h2><a href="#${g.slug}">${g.term}</a></h2>
      <p class="short">${g.short}</p>
      <p>${raw(renderMarkdown(g.long).html.replace(/^<p>|<\/p>$/g, ""))}</p>
      ${g.related.length ? html`<p class="related"><span>Related</span>${g.related.map((r, n) => html`${n ? html`<i aria-hidden="true">·</i>` : ""}<a href="#${r}">${termFor(r)?.term ?? r}</a>`)}</p>` : ""}
    </article>`,
  )}</div>
</div>`;
};

// ── lab ──────────────────────────────────────────────────────────────────
const HARNESS_ART = raw(`<svg width="260" height="170" viewBox="0 0 260 170" fill="none" aria-hidden="true">
  <circle cx="130" cy="85" r="62" stroke="var(--line-2)" stroke-width="1.5"/>
  <path d="M130 23a62 62 0 0 1 60.6 49.1" stroke="var(--ink)" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M184.2 66.3 190.6 72.1 194 64.2" stroke="var(--ink)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <g font-family="var(--sans)" font-size="11" fill="var(--ink-3)" text-anchor="middle">
    <text x="130" y="12">observe</text><text x="226" y="89">think</text><text x="130" y="166">act</text><text x="34" y="89">verify</text>
  </g>
  <g stroke-width="1.5"><circle cx="130" cy="23" r="5" fill="var(--ink)" stroke="var(--ink)"/><circle cx="192" cy="85" r="5" fill="var(--bg-2)" stroke="var(--ink-3)"/><circle cx="130" cy="147" r="5" fill="var(--bg-2)" stroke="var(--ink-3)"/><circle cx="68" cy="85" r="5" fill="var(--bg-2)" stroke="var(--ink-3)"/></g>
  <g fill="var(--ink-4)"><rect x="104" y="72" width="8" height="26" rx="2"/><rect x="115" y="62" width="8" height="36" rx="2"/><rect x="126" y="54" width="8" height="44" rx="2"/><rect x="137" y="66" width="8" height="32" rx="2"/><rect x="148" y="78" width="8" height="20" rx="2"/></g>
  <g fill="var(--ink)"><rect x="115" y="58" width="8" height="2" rx="1"/><rect x="137" y="62" width="8" height="2" rx="1"/></g>
</svg>`);
const FACTORY_ART = raw(`<svg width="280" height="150" viewBox="0 0 280 150" fill="none" aria-hidden="true">
  <path d="M10 75h260" stroke="var(--line-2)" stroke-width="1.5" stroke-dasharray="2 5" stroke-linecap="round"/>
  <g fill="var(--bg)" stroke="var(--ink-3)" stroke-width="1.5"><rect x="14" y="56" width="38" height="38" rx="8"/><rect x="68" y="56" width="38" height="38" rx="8"/><rect x="174" y="56" width="38" height="38" rx="8"/><rect x="228" y="56" width="38" height="38" rx="8"/></g>
  <rect x="121" y="56" width="38" height="38" rx="8" fill="var(--bg)" stroke="var(--ink)" stroke-width="1.5"/>
  <g fill="var(--ink)"><circle cx="140" cy="75" r="4"/><circle cx="140" cy="40" r="3.5"/><circle cx="140" cy="28" r="3.5"/><circle cx="140" cy="16" r="3.5"/><circle cx="130" cy="34" r="3.5"/><circle cx="150" cy="22" r="3.5"/></g>
  <g fill="var(--ink-3)"><circle cx="33" cy="75" r="3"/><circle cx="87" cy="75" r="3"/><circle cx="193" cy="75" r="3"/><circle cx="247" cy="75" r="3"/></g>
  <g font-family="var(--sans)" font-size="11" fill="var(--ink-3)" text-anchor="middle"><text x="33" y="114">spec</text><text x="87" y="114">build</text><text x="140" y="114" fill="var(--ink)">verify</text><text x="193" y="114">review</text><text x="247" y="114">ship</text></g>
  <text x="140" y="136" font-family="var(--sans)" font-size="10.5" fill="var(--ink-3)" text-anchor="middle">queue forms here</text>
</svg>`);

export const labIndex = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Interactive</div><h1>The lab.</h1><p>Toy models with made-up rates, built for intuition, not for quoting. Everything runs in your browser, and every setting lives in the URL, so anyone you share a link with starts from the same setup.</p></header>
  <div class="lab-grid">
    <a class="lab-tile" href="/lab/harness"><div class="art">${HARNESS_ART}</div><div><div class="eyebrow" style="margin:0">Simulator 01 · Toy model</div><h2>Harness simulator</h2><p>Pick a task, toggle tools, set the context window, choose compaction and verification. Step through one episode turn by turn, then run 500 of them.</p><span class="go">Open the simulator ${I("arrowRight", 15)}</span></div></a>
    <a class="lab-tile" href="/lab/factory"><div class="art">${FACTORY_ART}</div><div><div class="eyebrow" style="margin:0">Simulator 02 · Toy model</div><h2>Factory floor</h2><p>A live pipeline from spec to ship. Staff each station with agents or humans, and find the setups where adding agents makes lead time worse.</p><span class="go">Open the simulator ${I("arrowRight", 15)}</span></div></a>
  </div>
</div>`;

export const harnessLab = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow"><a href="/lab">Lab</a><span class="sep">/</span><span>Simulator 01</span><span class="sep">·</span><span>Toy model</span></div><h1>Harness simulator</h1><p>A stochastic toy model of a coding agent's loop, with made-up rates. It is not a benchmark, and its numbers are not measurements of any real agent. It's a way to build intuition for how tools, context and verification interact: change a knob, rerun, compare.</p></header>
  <div data-sim="harness"><noscript><p class="empty">The simulator needs JavaScript.</p></noscript></div>
</div>`;

export const factoryLab = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow"><a href="/lab">Lab</a><span class="sep">/</span><span>Simulator 02</span><span class="sep">·</span><span>Toy model</span></div><h1>Factory floor</h1><p>Work flows left to right. Agents are fast but make mistakes, verification catches some of them, and humans review at their own pace. Watch throughput, work in progress, lead time and escaped defects as they happen.</p><p><a href="/lab/factory#arrivals=12&amp;agents=0&amp;humans=6&amp;ci=0.2&amp;reviewers=1&amp;assist=0&amp;wip=0&amp;speed=6">Try this setup</a>: six human builders, one reviewer and weak CI. Add agents and lead time goes up, not down, because their extra defects keep coming back through review. A second reviewer brings lead time back down; better CI brings down escaped defects too.</p></header>
  <div data-sim="factory"><noscript><p class="empty">The simulator needs JavaScript.</p></noscript></div>
</div>`;

// ── search / saved / status / about ──────────────────────────────────────
export const searchPage = (q: string, results: Array<Ranked & { snippet: string }>) => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Search</div><h1>${q ? html`Results for “${q}”` : "Search the line"}</h1></header>
  <form class="search-form" action="/search" method="get"><input class="input" name="q" value="${q}" placeholder="harness, SWE-bench, compaction…" aria-label="Search" autofocus><button class="btn pri" type="submit">Search</button></form>
  ${q && !results.length ? html`<p class="empty">No matches. Try fewer words, or press <kbd>⌘K</kbd> to search lessons and the glossary too.</p>` : ""}
  <ol class="feed" data-feed>${results.map(
    (r) => html`<li class="row" data-id="${r.id}" data-url="${r.url}" data-href="${itemHref(r.id)}">
      <div class="score">${r.score}</div>
      <div><h2><a href="${itemHref(r.id)}">${Q(r.title)}</a></h2><div class="meta">${kindLabel(r.kind)}<span>${sourceOf(r)}</span><span>${ago(r.publishedAt)} ago</span></div>
      <p class="tl">${raw(r.snippet.replace(/<(?!\/?mark>)/g, "&lt;"))}</p></div>
      <div class="acts">${saveButton(r.id)}</div>
    </li>`,
  )}</ol>
</div>`;

export const savedPage = () => html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Your bench</div><h1>Saved</h1><p>Stored only in this browser. Export it as JSON any time.</p></header>
  <div class="btns" data-saved-actions hidden><button class="btn" type="button" data-export-saved>Export JSON</button><button class="btn ghost" type="button" data-clear-saved>Clear all</button></div>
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
export const statusPage = (runs: Run[], count: number) => {
  const healthy = runs.filter((r) => r.ok).length;
  const last = runs.reduce((a, r) => Math.max(a, r.started_at), 0);
  return html`<div class="wrap">
  <header class="page-h"><div class="eyebrow">Transparency</div><h1>Line status</h1><p>Every ingestion run, per source. A Cloudflare Cron Trigger fires every 30 minutes. Each source is fetched with a timeout, exponential-backoff retries and bounded concurrency (Effect), then classified and upserted into D1.</p></header>
  <div class="summary-strip">
    <span><span class="dot ${healthy === runs.length && runs.length ? "good" : runs.length ? "crit" : ""}"></span> <b>${healthy}</b> of <b>${runs.length}</b> sources healthy</span>
    <span>Last run <b>${last ? `${ago(last)} ago` : "never"}</b></span>
    <span><b>${count}</b> items on the line</span>
  </div>
  <div class="table-wrap"><table class="t"><thead><tr><th>Source</th><th>Status</th><th class="r">Fetched</th><th class="r">Kept</th><th class="r">Duration</th><th>When</th><th>Error</th></tr></thead><tbody>
  ${runs.length
    ? runs.map(
        (r) =>
          html`<tr><td>${r.source}</td><td><span class="st"><span class="dot ${r.ok ? "good" : "crit"}"></span>${r.ok ? "Healthy" : "Failed"}</span></td><td class="r">${r.fetched}</td><td class="r">${r.kept}</td><td class="r">${r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}</td><td class="muted">${ago(r.started_at)} ago</td><td class="err">${r.error ?? ""}</td></tr>`,
      )
    : html`<tr><td colspan="7" class="muted">No runs yet. The first cron tick will populate this.</td></tr>`}
  </tbody></table></div>
</div>`;
};

export const aboutPage = () => html`<div class="wrap" style="max-width:860px">
  <header class="page-h"><div class="eyebrow">About</div><h1>A newsroom and a classroom for the software factory.</h1>
  <p>swfactory tracks the research, tools and practice of building software with agents, and teaches the engineering discipline around them: harness engineering.</p></header>
  <div class="prose">
    <h2 id="stack">How it's built</h2>
    <ul>
      <li><strong>Cloudflare Workers</strong> render every page at the edge as plain HTML, with critical CSS inlined and one small ES module for interactivity. Pages are cached in the Workers Cache API with stale-while-revalidate.</li>
      <li><strong>D1</strong> stores items with an FTS5 full-text index. <strong>Cron Triggers</strong> restock the line every 30 minutes.</li>
      <li><strong>Effect</strong> runs the ingestion pipeline, with typed errors, timeouts, retries with exponential backoff and bounded concurrency, and the Worker itself.</li>
      <li><strong>Alchemy</strong> declares the infrastructure (Worker, D1, cron, assets, domain) in the same TypeScript program as the code that uses it.</li>
      <li>Speculation Rules prerender the page you're about to open, and cross-document View Transitions animate between them. No framework. One 28 KB display font, preloaded.</li>
    </ul>
    <h2 id="api">API</h2>
    <p>Every endpoint is a plain <code>GET</code>: open, cache-friendly, no key needed.</p>
  </div>
  <div class="api">
    ${[
      ["/api/items.json?kind=paper&tag=evals&sort=new&limit=20", "Ranked items, filterable by kind, tag and sort"],
      ["/api/items/arxiv%3A2310.06770", "A single item"],
      ["/api/search.json?q=context+compaction", "FTS5 full-text search with snippets"],
      ["/api/glossary.json", "All glossary terms"],
      ["/api/tracks.json", "Tracks and lessons (metadata)"],
      ["/feed.xml", "Atom feed of the top of the line"],
      ["/llms.txt", "Agent-readable site index. /llms-full.txt has every lesson in Markdown"],
      ["/learn/harness/agent-loop.md", "Any lesson as raw Markdown: append .md"],
    ].map(([p, d]) => html`<div class="api-row"><a href="${p!}"><code>${p!}</code></a><div class="muted">${d!}</div></div>`)}
  </div>
  <div class="prose">
    <h2 id="terminal">From your terminal</h2>
    <figure class="code"><figcaption><span>bash</span><button class="copy" data-copy type="button">Copy</button></figcaption><pre><code>curl ${SITE.domain}            # the front page, in ANSI
curl ${SITE.domain}/learn      # the curriculum
curl -s ${SITE.domain}/api/items.json | jq '.items[0]'</code></pre></figure>
    <h2 id="ranking">How ranking works</h2>
    <p>Each item gets a transparent <strong>factory score</strong>: keyword-rule relevance (titles count 1.5×) × an engagement multiplier (log of points and comments) × freshness decay with a 96-hour half-life. Open any item to see its raw relevance. No engagement farming, no personalization, no tracking.</p>
  </div>
</div>`;

export const notFound = (path: string) => html`<div class="wrap"><header class="page-h"><div class="eyebrow">404</div><h1>Nothing on this station.</h1>
<p><code>${path}</code> isn't part of the line. Press <kbd>⌘K</kbd> to search, or go back to <a href="/">the feed</a>.</p></header></div>`;

export const rawLesson = (t: Track, l: Lesson) =>
  `# ${l.title}\n\n> ${t.title} · ${l.minutes} min · ${SITE.origin}/learn/${t.slug}/${l.slug}\n\n${l.summary}\n\n${l.body
    .replace(/::widget\[([a-z-]+)\]/g, `(Interactive widget "$1" — open ${SITE.origin}/learn/${t.slug}/${l.slug} to use it.)`)
    .replace(/\[\[([a-z0-9-]+)\]\]/g, (_, s: string) => termFor(s)?.term ?? s)}\n`;

export type { Raw };

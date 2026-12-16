import { tracks } from "../content/tracks.ts";
import type { Ranked } from "../db/items.ts";
import { KINDS, TOPICS, type Carousel, type Kind } from "../domain/model.ts";
import { html, raw, type Raw } from "../lib/html.ts";
import { out } from "../lib/out.ts";
import { imgUrl } from "../img.ts";
import { artUrl, leadTopic, PALETTES, paletteOf } from "./art.ts";
import { ago, bibtex, credit, discussLabel, hasPic, human, I, itemHref, kindName, longDate, picImg, plural, Q } from "./pages.ts";
import { domainOf, whoOf, whoOfSource, type Who } from "./people.ts";

/**
 * The social front: a timeline of posts (Twitter's shape) with carousels, stories and an
 * explore grid (Instagram's). Every post is still a link to its source; nothing here is
 * a social network, there are no accounts, and follows and saves live in the browser.
 */

// ── identity ─────────────────────────────────────────────────────────────
export const avSrc = (w: Who) => (w.markOf ? imgUrl(w.markOf, 96) : w.login ? `/av/${w.login}.webp` : null);

export const avatar = (w: Who, size = 40) => {
  const src = avSrc(w);
  return html`<span class="av${w.square ? " sq" : ""}" style="--s:${size}px;--h:${w.hue}" aria-hidden="true"><span class="mono">${w.initials}</span>${src
    ? html`<img src="${src}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
    : ""}</span>`;
};

/** A source's own page: its posts, newest first. */
export const srcHref = (key: string) => `/?src=${encodeURIComponent(key)}`;

const iso = (t: number) => new Date(t).toISOString();
const NOUN: Record<Kind, string> = { paper: "paper", post: "post", discussion: "article", release: "release notes" };
const releaseTag = (id: string) => id.slice(id.lastIndexOf("@") + 1);

// ── carousels ────────────────────────────────────────────────────────────
const slidePic = (i: Ranked) => (hasPic(i) ? i.image! : null);
export const slideCount = (i: Ranked) => (i.slides ? 6 + (slidePic(i) ? 1 : 0) : 0);

const byline = (i: Ranked) =>
  i.kind === "paper" ? `${human(i.author) ?? "arXiv"} · arXiv` : i.kind === "discussion" ? domainOf(i.url) : human(i.author) && i.author !== i.source ? `${i.author} · ${i.source}` : i.source;
const ref = (i: Ranked) => (i.kind === "paper" ? `arXiv ${i.id.replace(/^arxiv:/, "")}` : domainOf(i.url));

const slide = (n: number, total: number, label: string, body: Raw, cls = "") => html`<section class="sl${cls ? ` ${cls}` : ""}" aria-label="Slide ${n} of ${total}: ${label}">
  <div class="sl-top"><span class="sl-k">${label}</span><span class="sl-n">${n}/${total}</span></div>
  ${body}
</section>`;

export const carousel = (i: Ranked, c: Carousel, o: { eager?: boolean } = {}) => {
  const p = paletteOf(i);
  const pic = slidePic(i);
  const total = slideCount(i);
  const brand = html`<p class="sl-brand"><span>swfactory</span><span>${ref(i)}</span></p>`;
  let n = 1;
  const slides: Raw[] = [
    html`<section class="sl sl-cover" aria-label="Slide 1 of ${total}">
      <img class="sl-art" src="${artUrl(i)}" alt="" width="400" height="500" decoding="async"${raw(o.eager ? "" : ' loading="lazy"')}>
      <div class="sl-top"><span class="pill"><i></i>${p.label}</span><span class="sl-n">1/${total}</span></div>
      <div class="sl-body">
        <p class="sl-hook">${Q(c.hook)}</p>
        ${c.stat ? html`<p class="sl-stat"><b>${c.stat.value}</b><span>${c.stat.label}</span></p>` : ""}
      </div>
      <div class="sl-foot">
        <p class="sl-title">${Q(i.title)}</p>
        <p class="sl-meta"><span>${byline(i)}</span><span>${longDate(i.publishedAt)}</span><span>${total} slides</span></p>
        <p class="sl-brand"><span>swfactory</span><span>${I("sparkle", 11)} AI summary</span></p>
      </div>
    </section>`,
  ];
  slides.push(slide(++n, total, "The problem", html`<div class="sl-body"><p class="sl-big">${Q(c.problem)}</p></div>${brand}`));
  slides.push(
    slide(
      ++n,
      total,
      "How it works",
      html`<div class="sl-body"><ol class="sl-steps">${c.steps.map((s, k) => html`<li><b>${k + 1}</b><span>${Q(s)}</span></li>`)}</ol></div>${brand}`,
    ),
  );
  if (pic)
    slides.push(
      slide(
        ++n,
        total,
        pic.kind === "figure" ? "From the paper" : `From the ${NOUN[i.kind]}`,
        html`<figure class="sl-fig ${pic.kind}"><span class="plate">${picImg(i, "(max-width: 600px) 80vw, 460px", [480, 960], { alt: pic.caption ?? "" })}</span>
          <figcaption>${pic.kind === "figure" ? html`${pic.caption ? html`${pic.caption.slice(0, 140)}${pic.caption.length > 140 ? "…" : ""} ` : ""}<span>${pic.credit ? credit(pic.credit) : "From the paper"}</span>` : html`<span>Preview from ${domainOf(i.url)}</span>`}</figcaption></figure>`,
        "sl-figure",
      ),
    );
  slides.push(
    slide(
      ++n,
      total,
      i.kind === "paper" ? "What they found" : "The takeaway",
      html`<div class="sl-body">${c.stat ? html`<p class="sl-stat big"><b>${c.stat.value}</b><span>${c.stat.label}</span></p>` : ""}<p class="sl-big${c.stat ? " sm" : ""}">${Q(c.result)}</p></div>${brand}`,
    ),
  );
  slides.push(slide(++n, total, "Why it matters for builders", html`<div class="sl-body"><p class="sl-big">${Q(c.why)}</p></div>${brand}`));
  slides.push(
    slide(
      ++n,
      total,
      "Go to the source",
      html`<div class="sl-body sl-end">
        <p class="sl-title">${Q(i.title)}</p>
        <p class="sl-meta"><span>${byline(i)}</span><span>${longDate(i.publishedAt)}</span></p>
        <div class="sl-btns"><a class="sl-btn" href="${out(i.url)}" target="_blank" rel="noopener">Read the ${NOUN[i.kind]} ${I("external", 15)}</a>${i.discussUrl ? html`<a class="sl-btn ghost" href="${i.discussUrl}" target="_blank" rel="noopener">${discussLabel(i)}</a>` : ""}</div>
      </div>
      <p class="sl-note">${I("sparkle", 13)}<span>Written by AI from the ${c.from === "abstract" ? "abstract" : c.from === "article" ? `${NOUN[i.kind]} itself` : "feed summary"}, then checked: every number on these slides appears in the source. Read the source before you quote it.</span></p>`,
      "sl-last",
    ),
  );
  return html`<div class="car" data-car style="--c-bg:${p.bg};--c-art:${p.art}" aria-roledescription="carousel" aria-label="${c.hook}">
  <div class="car-track" tabindex="0">${slides}</div>
  <button class="car-nav prev" type="button" aria-label="Previous slide" tabindex="-1">${I("chevronLeft", 18)}</button>
  <button class="car-nav next" type="button" aria-label="Next slide" tabindex="-1">${I("chevronRight", 18)}</button>
</div>`;
};

// ── other media ──────────────────────────────────────────────────────────
const releaseCard = (i: Ranked, w: Who) => {
  const p = PALETTES.tooling;
  return html`<a class="rel" href="${out(i.url)}" target="_blank" rel="noopener" style="--c-bg:${p.bg};--c-art:${p.art}">
  <span class="rel-top">${avatar(w, 36)}<span class="rel-repo">${i.source}</span></span>
  <span class="rel-v">${releaseTag(i.id)}</span>
  <span class="rel-foot"><span>Release notes on GitHub</span>${I("external", 15)}</span>
</a>`;
};

/** A paper with no figure and no carousel yet: its topic art and title, like a journal cover. */
const artCard = (i: Ranked) => {
  const p = paletteOf(i);
  return html`<a class="artcard" href="${itemHref(i.id)}" style="--c-bg:${p.bg};--c-art:${p.art}" tabindex="-1">
  <img class="sl-art" src="${artUrl(i)}" alt="" width="400" height="500" loading="lazy" decoding="async">
  <span class="pill"><i></i>${p.label}</span>
  <span class="artcard-t">${Q(i.title)}</span>
  <span class="artcard-ref">${ref(i)}</span>
</a>`;
};

const media = (i: Ranked, w: Who, o: { eager?: boolean }) => {
  if (i.slides) return carousel(i, i.slides, o);
  if (i.kind === "release") return releaseCard(i, w);
  if (i.image?.kind === "figure")
    return html`<a class="media fig" href="${itemHref(i.id)}" tabindex="-1">${picImg(i, "(max-width: 600px) calc(100vw - 72px), 516px", [480, 960], { eager: o.eager, alt: i.image.caption ?? "" })}</a>`;
  if (i.image?.kind === "og")
    return html`<a class="media og" href="${out(i.url)}" target="_blank" rel="noopener" tabindex="-1">${picImg(i, "(max-width: 600px) calc(100vw - 72px), 516px", [480, 960], { eager: o.eager })}<span class="og-host">${domainOf(i.url)}</span></a>`;
  if (i.kind === "paper") return artCard(i);
  return html`<a class="link-chip" href="${out(i.url)}" target="_blank" rel="noopener">${I("link", 14)}<span>${domainOf(i.url)}</span></a>`;
};

const actions = (i: Ranked, dots: number) => html`<footer class="post-a">
  <span class="acts-l">
    ${i.discussUrl ? html`<a class="act" href="${i.discussUrl}" target="_blank" rel="noopener" title="${discussLabel(i)}" aria-label="${discussLabel(i)}">${I("comment", 18)}${i.comments != null ? html`<span>${i.comments}</span>` : ""}</a>` : ""}
    ${i.points != null ? html`<span class="act" title="${plural(i.points, "point")} on ${i.source}" aria-label="${plural(i.points, "point")}">${I("up", 18)}<span>${i.points}</span></span>` : ""}
    <button class="act" type="button" data-share="${itemHref(i.id)}" aria-label="Copy link" title="Copy link">${I("share", 18)}</button>
    <a class="act" href="${out(i.url)}" target="_blank" rel="noopener" aria-label="Open the source" title="Open the source (o)">${I("external", 18)}</a>
  </span>
  ${dots ? html`<span class="car-dots" aria-hidden="true">${Array.from({ length: dots }, (_, n) => (n === 0 ? raw('<i class="on"></i>') : raw("<i></i>")))}</span>` : html`<span></span>`}
  <span class="acts-r"><button class="act" type="button" data-save="${i.id}" aria-pressed="false" aria-label="Save" title="Save (s)">${I("bookmark", 18)}</button></span>
</footer>`;

// ── posts ────────────────────────────────────────────────────────────────
export const post = (i: Ranked, o: { now?: number; eager?: boolean; detail?: boolean } = {}) => {
  const w = whoOf(i);
  const now = o.now ?? Date.now();
  const c = i.slides;
  const text = c ? c.caption : i.summary;
  // A social post's headline is someone talking, so it reads as body text, not a title.
  const say = i.source === "Bluesky";
  return html`<article class="post${o.detail ? " detail" : ""}${c ? " has-car" : ""}" data-id="${i.id}" data-url="${out(i.url)}" data-href="${itemHref(i.id)}" data-title="${i.title}" data-src="${i.source}" data-kind="${i.kind}">
  <a class="post-av" href="${srcHref(w.key)}" tabindex="-1" aria-hidden="true">${avatar(w, 40)}</a>
  <div class="post-b">
    <header class="post-h">
      <a class="who" href="${srcHref(w.key)}">${w.name}</a>
      ${w.handle && w.handle !== w.name ? html`<span class="handle">${w.handle}</span>` : ""}<span class="dotsep" aria-hidden="true">·</span>
      <a class="when" href="${itemHref(i.id)}"><time datetime="${iso(i.publishedAt)}" title="${new Date(i.publishedAt).toUTCString()}">${o.detail ? longDate(i.publishedAt) : ago(i.publishedAt, now)}</time></a>
      <span class="kind-chip k-${i.kind}">${kindName(i.kind)}${w.via ? html` · via ${w.via}` : ""}</span>
    </header>
    ${o.detail ? html`<h1 class="post-t${say ? " say" : ""}">${Q(i.title)}</h1>` : html`<h2 class="post-t${say ? " say" : ""}"><a href="${itemHref(i.id)}">${Q(i.title)}</a></h2>`}
    ${text ? html`<p class="post-x">${Q(text)}${c ? html`<span class="ai" title="Written by AI from the ${c.from}, checked against it">${I("sparkle", 12)}AI</span>` : ""}</p>` : ""}
    ${media(i, w, o)}
    ${i.tags.length ? html`<p class="post-tags">${i.tags.slice(0, 3).map((t) => html`<a href="/?tag=${t}">#${t}</a>`)}</p>` : ""}
    ${actions(i, slideCount(i))}
  </div>
</article>`;
};

// ── stories ──────────────────────────────────────────────────────────────
export interface StoryGroup {
  who: Who;
  items: Ranked[];
}

/** One circle per source with something new in the window, busiest-first within the freshest. */
export const storyGroups = (recent: Ranked[], max = 16): StoryGroup[] => {
  const by = new Map<string, Ranked[]>();
  for (const i of recent) by.set(i.source, [...(by.get(i.source) ?? []), i]);
  return [...by.entries()]
    .map(([source, items]) => ({ who: whoOfSource(source, items[0]!), items: items.slice(0, 6) }))
    .sort((a, b) => b.items[0]!.publishedAt - a.items[0]!.publishedAt)
    .slice(0, max);
};

const storyJson = (groups: StoryGroup[], now: number) =>
  JSON.stringify(
    groups.map((g) => ({
      name: g.who.name,
      handle: g.who.handle,
      av: avSrc(g.who),
      ini: g.who.initials,
      hue: g.who.hue,
      sq: g.who.square,
      items: g.items.map((i) => {
        const p = paletteOf(i);
        return {
          id: i.id,
          t: i.title,
          h: itemHref(i.id),
          u: out(i.url),
          k: kindName(i.kind),
          a: ago(i.publishedAt, now),
          pic: hasPic(i) ? imgUrl(i, 960) : null,
          fig: i.image?.kind === "figure",
          art: artUrl(i),
          bg: p.bg,
          ink: p.art,
          topic: p.label,
          hook: i.slides?.hook ?? null,
          x: (i.slides?.caption ?? i.summary).slice(0, 240),
        };
      }),
    })),
  ).replace(/</g, "\\u003c");

export const storiesTray = (groups: StoryGroup[], now = Date.now()) =>
  groups.length
    ? html`<div class="stories" aria-label="Stories from the last two days">
  <div class="stories-row">${groups.map(
    (g, n) => html`<button class="story" type="button" data-story="${n}" data-ids="${g.items.map((i) => i.id).join(" ")}" aria-label="${g.who.name}: ${plural(g.items.length, "new story", "new stories")}">
    <span class="story-ring">${avatar(g.who, 58)}</span><span class="story-nm">${g.who.name}</span></button>`,
  )}</div>
</div>
<script type="application/json" id="stories-data">${raw(storyJson(groups, now))}</script>`
    : "";

// ── right sidebar ────────────────────────────────────────────────────────
export interface SideData {
  stats: { day: number; daySources: number; carousels: number; weekTags: Array<{ tag: string; n: number }>; lastIngest: number | null };
  sources: Array<{ source: string; kind: Kind; n: number; url: string }>;
}

export const followButton = (key: string, big = false) =>
  html`<button class="follow${big ? " big" : ""}" type="button" data-follow="${key}" aria-pressed="false"><span class="f-off">Follow</span><span class="f-on">Following</span></button>`;

const lessonCount = () => tracks.reduce((a, t) => a + t.lessons.length, 0);

export const sideRight = (d: SideData) => html`<aside class="side-r" aria-label="On the line">
  <button class="side-search" type="button" data-palette>${I("search", 17)}<span>Search the line</span><kbd>⌘K</kbd></button>
  <section class="card">
    <h2 class="card-h">Today on the line</h2>
    <p class="card-sub">${d.stats.lastIngest ? html`Restocked ${ago(d.stats.lastIngest)} ago, every 30 minutes.` : "Restocked every 30 minutes."}</p>
    <div class="tiles">
      <div class="tile-n"><span>New today</span><b>${d.stats.day}</b></div>
      <div class="tile-n"><span>Carousels</span><b>${d.stats.carousels}</b></div>
      <div class="tile-n"><span>Lessons</span><b>${lessonCount()}</b></div>
    </div>
  </section>
  ${d.stats.weekTags.length
    ? html`<section class="card">
    <h2 class="card-h">Trending this week</h2>
    <ol class="trends">${d.stats.weekTags.slice(0, 5).map(
      (t, n) => html`<li><a href="/?tag=${t.tag}"><span class="tr-k">${n + 1} · ${PALETTES[t.tag as keyof typeof PALETTES]?.label ?? t.tag}</span><b>#${t.tag}</b><span class="tr-n">${plural(t.n, "story", "stories")}</span></a></li>`,
    )}</ol>
  </section>`
    : ""}
  ${d.sources.length
    ? html`<section class="card">
    <h2 class="card-h">Sources to follow</h2>
    <ul class="who-list">${d.sources.slice(0, 6).map((s) => {
      const w = whoOfSource(s.source, s);
      return html`<li><a class="who-row" href="${srcHref(s.source)}">${avatar(w, 40)}<span><b>${w.name}</b><small>${w.handle} · ${plural(s.n, "story", "stories")}</small></span></a>${followButton(s.source)}</li>`;
    })}</ul>
  </section>`
    : ""}
  <section class="card">
    <h2 class="card-h">Learn the craft</h2>
    <div class="rail-list">${tracks.map(
      (t) => html`<a class="rail-item" href="/learn/${t.slug}/${t.lessons[0]!.slug}" data-track="${t.slug}" data-total="${t.lessons.length}">
        <span class="ring" data-n="0/${t.lessons.length}"></span><div><b>${t.title}</b><span>${t.lessons.length} lessons · ${t.lessons.reduce((a, l) => a + l.minutes, 0)} min</span></div></a>`,
    )}</div>
  </section>
  <nav class="side-foot" aria-label="Site"><a href="/week">This week</a><a href="/about">About</a><a href="/about#api">API</a><a href="/feed.xml">Atom</a><a href="/llms.txt">llms.txt</a><a href="/status">Status</a><span>Press <kbd>?</kbd> for shortcuts</span></nav>
</aside>`;

// ── timeline ─────────────────────────────────────────────────────────────
/** Latest (the default) is newest first; Top is the factory ranking; Following is newest first from followed sources. */
export type Tab = "latest" | "top" | "following";
export interface TimelineQ {
  tab: Tab;
  kind?: Kind | undefined;
  tag?: string | undefined;
  src: string[];
}
export interface TimelineData {
  items: Ranked[];
  q: TimelineQ;
  side: SideData;
  stories: StoryGroup[];
  /** One source's page. */
  profile?: { who: Who; n: number } | undefined;
}

export const tlHref = (q: TimelineQ, patch: Partial<TimelineQ> = {}) => {
  const n = { ...q, ...patch };
  const p = new URLSearchParams();
  if (n.tab === "top") p.set("sort", "top");
  if (n.tab === "following") p.set("following", "1");
  for (const s of n.src) p.append("src", s);
  if (n.kind) p.set("kind", n.kind);
  if (n.tag) p.set("tag", n.tag);
  const s = p.toString();
  return s ? `/?${s}` : "/";
};
const cur = (on: boolean) => raw(on ? ' aria-current="page"' : "");

export const timeline = (d: TimelineData) => {
  const now = Date.now();
  const { q } = d;
  const base: TimelineQ = { ...q, src: q.tab === "following" ? q.src : [] };
  const head = d.profile
    ? html`<div class="tl-head"><div class="tl-title"><a class="back" href="/" aria-label="Back to the timeline">${I("arrowLeft", 18)}</a><div><h1>${d.profile.who.name}</h1><p>${plural(d.profile.n, "story", "stories")}</p></div></div></div>
      <section class="profile">${avatar(d.profile.who, 76)}<div class="profile-b"><h2>${d.profile.who.name}</h2><p class="handle">${d.profile.who.handle}</p></div>${followButton(d.profile.who.key, true)}</section>`
    : html`<div class="tl-head">
      <h1 class="vh">swfactory: news, papers and lessons on the software factory and harness engineering</h1>
      <nav class="tl-tabs" aria-label="Timeline">
        <a href="${tlHref(base, { tab: "latest", src: [] })}"${cur(q.tab === "latest")}><span>Latest</span></a>
        <a href="${tlHref(base, { tab: "top", src: [] })}"${cur(q.tab === "top")}><span>Top</span></a>
        <a href="${tlHref(base, { tab: "following" })}" data-following-tab${cur(q.tab === "following")}><span>Following</span></a>
      </nav>
    </div>`;
  const chips = html`<nav class="chips" aria-label="Filter">
    <a class="chip" href="${tlHref(q, { kind: undefined })}"${cur(!q.kind)}>All</a>
    ${KINDS.map((k) => html`<a class="chip" href="${tlHref(q, { kind: k.id })}"${cur(q.kind === k.id)}>${k.label}</a>`)}
    ${q.tag ? html`<a class="chip on" href="${tlHref(q, { tag: undefined })}" aria-label="Remove #${q.tag} filter">#${q.tag} ${I("close", 13)}</a>` : ""}
  </nav>`;
  const empty =
    q.tab === "following" && !q.src.length
      ? html`<div class="empty-state" data-following-empty><h2>Follow a few sources</h2><p>Your Following tab shows their stories, newest first. Follows stay in this browser.</p>
          <ul class="who-list">${d.side.sources.map((s) => {
            const w = whoOfSource(s.source, s);
            return html`<li><a class="who-row" href="${srcHref(s.source)}">${avatar(w, 40)}<span><b>${w.name}</b><small>${w.handle}</small></span></a>${followButton(s.source)}</li>`;
          })}</ul></div>`
      : html`<div class="empty-state"><h2>Nothing here yet</h2><p><a href="/">Back to the timeline</a></p></div>`;
  return html`<div class="tlp">
  <div class="tcol">
    ${head}
    ${d.profile ? "" : html`${storiesTray(d.stories, now)}${chips}`}
    <div class="posts" data-feed>${d.items.length ? d.items.map((i, n) => post(i, { now, eager: n < 2 })) : empty}</div>
    ${d.items.length >= 60 ? html`<p class="tl-end">That's the ${q.tab === "top" ? "top" : "latest"} 60. <a href="/search">Search</a> for older stories.</p>` : ""}
  </div>
  ${sideRight(d.side)}
</div>`;
};

// ── explore ──────────────────────────────────────────────────────────────
const tile = (i: Ranked) => {
  const p = paletteOf(i);
  const over = html`<span class="tile-over"><b>${Q(i.title)}</b><span>${i.comments != null ? html`${I("comment", 15)}${i.comments}` : ""}${i.points != null ? html`${I("up", 15)}${i.points}` : ""}</span></span>`;
  if (i.slides)
    return html`<a class="tile t-car" href="${itemHref(i.id)}" style="--c-bg:${p.bg};--c-art:${p.art}"><img src="${artUrl(i)}" alt="" loading="lazy" decoding="async" width="400" height="500"><span class="tile-hook">${Q(i.slides.hook)}</span><span class="tile-ic" title="Carousel">${I("stack", 17)}</span>${over}</a>`;
  if (hasPic(i)) return html`<a class="tile t-pic ${i.image!.kind}" href="${itemHref(i.id)}">${picImg(i, "(max-width: 600px) 33vw, 200px", [240, 480])}${over}</a>`;
  if (i.kind === "release")
    return html`<a class="tile t-rel" href="${itemHref(i.id)}" style="--c-bg:${PALETTES.tooling.bg};--c-art:${PALETTES.tooling.art}"><span class="tile-src">${i.source}</span><b>${releaseTag(i.id)}</b>${over}</a>`;
  return html`<a class="tile t-txt" href="${itemHref(i.id)}" style="--c-bg:${p.bg};--c-art:${p.art}"><img src="${artUrl(i)}" alt="" loading="lazy" decoding="async" width="400" height="500"><span class="tile-hook">${Q(i.title)}</span>${over}</a>`;
};

export const explore = (items: Ranked[], tag: string | undefined, side: SideData) => html`<div class="tlp">
  <div class="tcol">
    <div class="tl-head"><div class="tl-title"><div><h1>Explore</h1><p>${tag ? html`Everything tagged #${tag}` : "The line at a glance: carousels, figures and previews"}</p></div></div></div>
    <nav class="chips" aria-label="Topics">
      <a class="chip" href="/explore"${cur(!tag)}>All</a>
      ${TOPICS.map((t) => html`<a class="chip" href="/explore?tag=${t.id}"${cur(tag === t.id)}><i class="chip-dot" style="background:${PALETTES[t.id].art}"></i>${PALETTES[t.id].label}</a>`)}
    </nav>
    ${items.length ? html`<div class="grid">${items.map(tile)}</div>` : html`<div class="empty-state"><h2>Nothing tagged #${tag ?? ""} yet</h2><p><a href="/explore">See everything</a></p></div>`}
  </div>
  ${sideRight(side)}
</div>`;

// ── the week ─────────────────────────────────────────────────────────────
export const weekPage = (d: { picks: Ranked[]; rest: Ranked[]; range: string; side: SideData }) => {
  const now = Date.now();
  return html`<div class="tlp">
  <div class="tcol">
    <div class="tl-head"><div class="tl-title"><div><h1>The week</h1><p>${d.range} · the strongest stories of the last seven days</p></div></div></div>
    ${d.picks.length
      ? html`<h2 class="tl-sub">Top ${d.picks.length}</h2><div class="posts" data-feed>${d.picks.map((i, n) => post(i, { now, eager: n < 2 }))}</div>`
      : html`<div class="empty-state"><h2>A quiet week</h2><p><a href="/">Back to the timeline</a></p></div>`}
    ${d.rest.length ? html`<h2 class="tl-sub">The rest of the week</h2><div class="posts" data-feed>${d.rest.map((i) => post(i, { now }))}</div>` : ""}
    <p class="tl-end">Ranked by the <a href="/about#ranking">factory score</a> without its freshness decay. The top ${d.picks.length || 5} take at most two of each kind and each link once. <a href="/api/week.json">JSON</a></p>
  </div>
  ${sideRight(d.side)}
</div>`;
};

// ── a story's own page ───────────────────────────────────────────────────
export const storyPage = (i: Ranked, related: Ranked[], side: SideData) => {
  const isPaper = i.id.startsWith("arxiv:");
  const ax = i.id.replace(/^arxiv:/, "");
  const topic = leadTopic(i);
  return html`<div class="tlp">
  <div class="tcol">
    <div class="tl-head"><div class="tl-title"><a class="back" href="/" aria-label="Back to the timeline" data-back>${I("arrowLeft", 18)}</a><div><p class="tl-h">${kindName(i.kind)}</p><p>${i.source}</p></div></div></div>
    ${post(i, { detail: true, eager: true })}
    <section class="detail">
      ${i.dead ? html`<p class="gone" role="note">${I("alert", 15)}<span>This page was gone the last two times we checked, so the story is no longer in the timeline. The Internet Archive may have a copy.</span></p>` : ""}
      <div class="btns">
        ${i.dead
          ? html`<a class="btn pri" href="https://web.archive.org/web/${i.url}" target="_blank" rel="noopener">Archived copy ${I("external", 15)}</a><a class="btn" href="${out(i.url)}" target="_blank" rel="noopener">Original link</a>`
          : html`<a class="btn pri" href="${out(i.url)}" target="_blank" rel="noopener">Read the ${NOUN[i.kind]} ${I("external", 15)}</a>`}
        ${isPaper ? html`<a class="btn" href="https://arxiv.org/pdf/${ax}" target="_blank" rel="noopener">PDF</a><a class="btn" href="https://alphaxiv.org/abs/${ax}" target="_blank" rel="noopener">Discuss on alphaXiv</a>` : ""}
        ${i.discussUrl ? html`<a class="btn" href="${i.discussUrl}" target="_blank" rel="noopener">${discussLabel(i)}</a>` : ""}
      </div>
      ${i.summary ? html`<h2 class="detail-h">${isPaper ? "Abstract" : i.kind === "release" ? "Release notes" : "From the source"}</h2><p class="abstract">${Q(i.summary)}</p>` : ""}
      <details class="record"><summary>Record</summary>
        <dl class="kv">
          <dt>ID</dt><dd><code>${i.id}</code></dd>
          <dt>Source</dt><dd><a href="${i.url}">${i.url}</a></dd>
          <dt>Topics</dt><dd class="post-tags">${i.tags.map((t) => html`<a href="/?tag=${t}">#${t}</a>`)}</dd>
          <dt>Relevance</dt><dd>${i.relevance} <span class="muted">from keyword rules, titles weighted 1.5×</span></dd>
          ${i.points != null ? html`<dt>Engagement</dt><dd>${plural(i.points, "point")} · ${plural(i.comments ?? 0, "comment")}</dd>` : ""}
          ${i.slides ? html`<dt>Carousel</dt><dd>Written by ${i.slides.model.replace(/^@cf\//, "")} from the ${i.slides.from}, ${ago(i.slides.at)} ago</dd>` : ""}
          <dt>JSON</dt><dd><a href="/api/items/${encodeURIComponent(i.id)}">/api/items/${encodeURIComponent(i.id)}</a></dd>
        </dl>
        ${isPaper ? html`<figure class="code"><figcaption><span>bibtex</span><button class="copy" data-copy type="button">Copy</button></figcaption><pre><code>${bibtex(i)}</code></pre></figure>` : ""}
      </details>
    </section>
    ${related.length ? html`<h2 class="tl-sub">More on #${i.tags[0] ?? topic}</h2><div class="posts" data-feed>${related.map((r) => post(r))}</div>` : ""}
  </div>
  ${sideRight(side)}
</div>`;
};

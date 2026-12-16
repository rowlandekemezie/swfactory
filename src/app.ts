import * as Effect from "effect/Effect";
import type { Raw } from "./lib/html.ts";
import { glossary } from "./content/glossary.ts";
import { SEED } from "./content/seed.ts";
import { tracks } from "./content/tracks.ts";
import type { Items, Ranked } from "./db/items.ts";
import * as D from "./domain/digest.ts";
import { KINDS, TOPICS, type Kind } from "./domain/model.ts";
import { refine } from "./ingest/pipeline.ts";
import { fnv1a } from "./ingest/sources.ts";
import { BUILD } from "./generated/assets.ts";
import { imgUrl } from "./img.ts";
import { page, SITE } from "./render/layout.ts";
import * as LD from "./render/schema.ts";
import * as P from "./render/pages.ts";
import * as S from "./render/social.ts";
import { ART_RE, coverArt, isTopic } from "./render/art.ts";
import { whoOfSource } from "./render/people.ts";
import * as T from "./render/text.ts";

/**
 * The whole site as one function: web Request in, web Response out.
 * Everything here is an Effect so data access, caching and errors compose.
 */

type Headers = Record<string, string>;
const H_HTML = { "content-type": "text/html; charset=utf-8" };
// API responses are for programs and agents, not search results.
const H_JSON = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "x-robots-tag": "noindex" };
const H_TEXT = { "content-type": "text/plain; charset=utf-8" };
const CACHE_SHORT = "public, max-age=0, s-maxage=60, stale-while-revalidate=600";
const CACHE_STATIC = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

const SECURITY: Headers = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'",
};

const respond = (req: Request, body: string, headers: Headers, status = 200, cache = CACHE_SHORT): Response => {
  const etag = `W/"${fnv1a(body)}-${body.length.toString(36)}"`;
  const h = new Headers({ ...SECURITY, ...headers, etag, "cache-control": status === 200 ? cache : "no-store", vary: "accept, user-agent" });
  if (status === 200 && req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: h });
  return new Response(req.method === "HEAD" ? null : body, { status, headers: h });
};
const json = (req: Request, data: unknown, cache = CACHE_SHORT) => respond(req, JSON.stringify(data), H_JSON, 200, cache);

const isTerminal = (req: Request) => {
  const ua = req.headers.get("user-agent") ?? "";
  const accept = req.headers.get("accept") ?? "";
  return /^(curl|wget|httpie|xh)\//i.test(ua) && !accept.includes("text/html");
};

const parseKind = (s: string | null): Kind | undefined => (KINDS.some((k) => k.id === s) ? (s as Kind) : undefined);
const parseTag = (s: string | null) => (TOPICS.some((t) => t.id === s) ? s! : undefined);

let seeded = false;
/** First request on an empty database plants the canonical reading list. */
export const ensureSeeded = (items: Items) =>
  seeded
    ? Effect.void
    : Effect.gen(function* () {
        if ((yield* items.count) === 0) yield* items.upsertAll(refine(SEED, Date.now() - 864e5 * 30));
        seeded = true;
      });

export const route = (req: Request, items: Items) =>
  Effect.gen(function* () {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const sp = url.searchParams;
    const html = (title: string, body: Raw, extra: Partial<Parameters<typeof page>[0]> = {}, status = 200) =>
      respond(req, page({ title, path, body, origin: url.origin, ...extra }), H_HTML, status);

    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    yield* ensureSeeded(items);

    const side = Effect.gen(function* () {
      const [stats, sources] = yield* Effect.all([items.stats, items.topSources(8)]);
      return { stats, sources } satisfies S.SideData;
    });
    const social = { bodyClass: "social" };

    // ── timeline ──
    if (path === "/") {
      const src = sp.getAll("src").filter(Boolean).slice(0, 40);
      // Newest first unless the reader asks for the ranking (?sort=top). ?sort=new is the old Latest link.
      const tab: S.Tab = sp.get("following") ? "following" : sp.get("sort") === "top" ? "top" : "latest";
      const q: S.TimelineQ = { tab, kind: parseKind(sp.get("kind")), tag: parseTag(sp.get("tag")), src };
      const profileOf = tab !== "following" && src.length === 1 ? src[0]! : null;
      const list = tab === "following" && !src.length ? [] : yield* items.feed({ kind: q.kind, tag: q.tag, sources: src, sort: tab === "top" && !profileOf ? "hot" : "new", latestReleaseOnly: !profileOf, limit: 60 });
      if (isTerminal(req)) return respond(req, T.terminalHome(list), H_TEXT);
      const sd = yield* side;
      const plain = tab !== "following" && !q.kind && !q.tag && !src.length;
      const stories = plain ? S.storyGroups(yield* items.recent(48)) : [];
      const profile = profileOf && list[0] ? { who: whoOfSource(profileOf, list[0]), n: list.length } : undefined;
      // A source's profile is its own page; every other filter of the timeline canonicalizes to /.
      const at = profile ? `/?src=${encodeURIComponent(profileOf!)}` : "/";
      const name = profile ? `${profile.who.name} on ${SITE.name}` : `${SITE.name}: the software factory, daily`;
      const desc = profile ? `The latest from ${profile.who.name}, collected by ${SITE.name}.` : SITE.tagline;
      return html(profile ? profile.who.name : "swfactory", S.timeline({ items: list, q, side: sd, stories, profile }), {
        ...social,
        path: at,
        description: desc,
        noindex: (!!src.length && !profile) || tab === "following",
        jsonLd: LD.graph([
          LD.webPage("CollectionPage", at, name, desc, {
            mainEntity: {
              "@type": "ItemList",
              itemListOrder: "https://schema.org/ItemListOrderDescending",
              itemListElement: list.slice(0, 20).map((i, n) => ({ "@type": "ListItem", position: n + 1, url: `${SITE.origin}${P.itemHref(i.id)}`, name: i.title })),
            },
          }),
        ]),
      });
    }
    if (path === "/explore") {
      const tag = parseTag(sp.get("tag"));
      const list = yield* items.feed({ tag, limit: 60 });
      const desc = "The software factory at a glance: carousels, paper figures and previews.";
      return html(tag ? `Explore #${tag}` : "Explore", S.explore(list, tag, yield* side), {
        ...social,
        path: "/explore",
        description: desc,
        jsonLd: LD.graph([LD.webPage("CollectionPage", "/explore", "Explore", desc, { breadcrumb: LD.breadcrumbs([[SITE.name, "/"], ["Explore", "/explore"]]) })]),
      });
    }
    if (path === "/week" || path === "/week.txt" || path === "/api/week.json") {
      const now = Date.now();
      const all = yield* items.recent(24 * 7, 1000);
      const scored = (xs: Ranked[]) => xs.map((i) => ({ ...i, score: D.weekScore(i) }));
      const picks = scored(D.weekTop(all, now));
      const rest = scored(D.weekRest(all, picks, now));
      const range = D.weekRange(now);
      const draft = D.draftThread(picks, now, SITE.origin).map((text) => ({ text, length: D.xLength(text) }));
      if (path === "/api/week.json") return json(req, { generatedAt: new Date(now).toISOString(), range, from: new Date(now - D.WEEK_MS).toISOString(), picks, rest, draft });
      if (path === "/week.txt") return respond(req, T.weekDraft(draft, range), { ...H_TEXT, "x-robots-tag": "noindex" });
      if (isTerminal(req)) return respond(req, T.terminalWeek(picks, rest, range), H_TEXT);
      const desc = `The strongest stories on AI coding agents from ${range}: papers, releases, threads and posts, ranked.`;
      return html("The week", S.weekPage({ picks, rest, range, side: yield* side }), {
        ...social,
        description: desc,
        jsonLd: LD.graph([
          LD.webPage("CollectionPage", "/week", "The week", desc, {
            mainEntity: {
              "@type": "ItemList",
              itemListOrder: "https://schema.org/ItemListOrderDescending",
              itemListElement: picks.map((i, n) => ({ "@type": "ListItem", position: n + 1, url: `${SITE.origin}${P.itemHref(i.id)}`, name: i.title })),
            },
          }),
        ]),
      });
    }
    // Reels became the stories viewer and the carousels; keep old links working.
    if (path === "/reels") return Response.redirect(`${url.origin}/${url.search}`, 301);
    if (path.startsWith("/i/")) {
      const id = decodeURIComponent(path.slice(3));
      const item = yield* items.get(id);
      if (!item) return html("Not found", P.notFound(path), { noindex: true }, 404);
      const related = yield* items.related(item);
      const pic = item.image && item.image.kind !== "mark" ? imgUrl(item, 1200, "jpg") : undefined;
      const description = (item.slides?.caption ?? item.summary).slice(0, 200) || item.title;
      return html(item.title, S.storyPage(item, related, yield* side), {
        ...social,
        description,
        ...(pic ? { image: pic, imageAlt: item.image?.caption ?? item.title } : {}),
        ogType: "article",
        published: new Date(item.publishedAt).toISOString(),
        jsonLd: LD.graph(LD.itemNodes(item, path, description, pic && (pic.startsWith("http") ? pic : SITE.origin + pic))),
      });
    }
    const art = ART_RE.exec(path);
    if (art) {
      if (!isTopic(art[1]!)) return respond(req, "Not found", H_TEXT, 404);
      return respond(req, coverArt(art[1], art[2]!), { "content-type": "image/svg+xml; charset=utf-8" }, 200, "public, max-age=31536000, immutable");
    }
    if (path === "/search") {
      const q = (sp.get("q") ?? "").slice(0, 120);
      const results = q ? yield* items.search(q) : [];
      return html(q ? `Search: ${q}` : "Search", P.searchPage(q, results), { noindex: true });
    }
    if (path === "/saved") return html("Saved", P.savedPage(), { noindex: true });
    if (path === "/status") {
      const [runs, count] = yield* Effect.all([items.runs(60), items.count]);
      return html("Status", P.statusPage(runs, count), { noindex: true });
    }
    if (path === "/about")
      return html("About", P.aboutPage(), { description: "What swfactory is, where its stories come from, how ranking works, and its open API.", image: "/og/about.png", jsonLd: LD.graph(LD.aboutNodes()) });

    // ── learn ──
    if (path === "/learn") {
      if (isTerminal(req)) return respond(req, T.terminalLearn(), H_TEXT);
      return html("Learn", P.learnIndex(), { description: "Hands-on tracks on harness engineering, evals and building the software factory.", image: "/og/learn.png", jsonLd: LD.graph(LD.learnNodes()) });
    }
    const lm = /^\/learn\/([a-z0-9-]+)\/([a-z0-9-]+?)(\.md)?$/.exec(path);
    if (lm) {
      const t = tracks.find((x) => x.slug === lm[1]);
      const l = t?.lessons.find((x) => x.slug === lm[2]);
      if (!t || !l) return html("Not found", P.notFound(path), { noindex: true }, 404);
      const lessonPath = `/learn/${t.slug}/${l.slug}`;
      // The Markdown copy points search engines at the HTML lesson as the one to rank.
      if (lm[3] || isTerminal(req))
        return respond(req, P.rawLesson(t, l), { "content-type": "text/markdown; charset=utf-8", link: `<${SITE.origin}${lessonPath}>; rel="canonical"` }, 200, CACHE_STATIC);
      return html(l.title, P.lessonPage(t, l), {
        description: l.summary,
        image: `/og/${t.slug}-${l.slug}.png`,
        ogType: "article",
        alternates: [{ type: "text/markdown", href: `${lessonPath}.md`, title: "Markdown" }],
        jsonLd: LD.graph(LD.lessonNodes(t, l)),
      });
    }
    const tm = /^\/learn\/([a-z0-9-]+)$/.exec(path);
    if (tm) {
      const t = tracks.find((x) => x.slug === tm[1]);
      if (t) return Response.redirect(`${url.origin}/learn/${t.slug}/${t.lessons[0]!.slug}`, 302);
    }
    if (path === "/glossary") return html("Glossary", P.glossaryPage(), { description: `${glossary.length} terms for harness engineering and the software factory.`, image: "/og/glossary.png", jsonLd: LD.graph(LD.glossaryNodes()) });
    if (path.startsWith("/lab")) {
      const sims = {
        "/lab/harness": ["Harness simulator", "A toy Monte-Carlo model of a coding agent's harness: tools, context, compaction, verification. Made-up rates, built for intuition."],
        "/lab/factory": ["Factory floor", "A toy queueing model of a software factory: agents, CI, reviewers, WIP limits and lead time."],
      } as const;
      const apps = Object.entries(sims).map(([p, [n, d]]) => LD.simulator(p, n, d));
      if (path === "/lab") {
        const desc = "Interactive toy models of an agent harness and a software factory that run in your browser, and Proofworks, a game about proving software works.";
        return html("Lab", P.labIndex(), { description: desc, image: "/og/lab.png", jsonLd: LD.graph(LD.labNodes("/lab", "Lab", desc, [...apps, LD.proofworks()])) });
      }
      const sim = path === "/lab/harness" || path === "/lab/factory" ? sims[path] : undefined;
      if (sim) {
        const body = path === "/lab/harness" ? P.harnessLab() : P.factoryLab();
        const app = apps.find((a) => a["@id"] === `${SITE.origin}${path}#app`)!;
        return html(sim[0], body, { description: sim[1], image: `/og/lab-${path.slice(5)}.png`, jsonLd: LD.graph(LD.labNodes(path, sim[0], sim[1], [app])) });
      }
    }

    // ── machine-readable ──
    if (path === "/api/items.json") {
      const limit = Math.min(200, Math.max(1, Number(sp.get("limit")) || 50));
      const list = yield* items.feed({ kind: parseKind(sp.get("kind")), tag: parseTag(sp.get("tag")), sort: sp.get("sort") === "new" ? "new" : "hot", limit });
      return json(req, { generatedAt: new Date().toISOString(), count: list.length, items: list });
    }
    if (path.startsWith("/api/items/")) {
      const item = yield* items.get(decodeURIComponent(path.slice("/api/items/".length)));
      return item ? json(req, item) : respond(req, JSON.stringify({ error: "not_found" }), H_JSON, 404);
    }
    if (path === "/api/search.json") {
      const q = (sp.get("q") ?? "").slice(0, 120);
      const results = q ? yield* items.search(q, Math.min(50, Number(sp.get("limit")) || 20)) : [];
      return json(req, { q, results });
    }
    if (path === "/api/glossary.json") return json(req, glossary, CACHE_STATIC);
    if (path === "/api/tracks.json")
      return json(req, tracks.map((t) => ({ ...t, lessons: t.lessons.map(({ body: _b, ...l }) => ({ ...l, url: `/learn/${t.slug}/${l.slug}`, markdown: `/learn/${t.slug}/${l.slug}.md` })) })), CACHE_STATIC);
    if (path === "/api/stats.json") return json(req, yield* items.stats);
    if (path === "/feed.xml") return respond(req, T.atom(yield* items.feed({ limit: 50 })), { "content-type": "application/atom+xml; charset=utf-8" });
    if (path === "/llms.txt") return respond(req, T.llmsTxt(), H_TEXT, 200, CACHE_STATIC);
    if (path === "/llms-full.txt") return respond(req, T.llmsFull(), H_TEXT, 200, CACHE_STATIC);
    if (path === "/sitemap.xml") return respond(req, T.sitemap(yield* items.feed({ sort: "new", limit: 500 })), { "content-type": "application/xml; charset=utf-8" });
    if (path === "/robots.txt") return respond(req, T.robots(), H_TEXT, 200, CACHE_STATIC);
    if (path === "/manifest.webmanifest") return respond(req, T.manifest(), { "content-type": "application/manifest+json" }, 200, CACHE_STATIC);
    if (path === "/og.svg") return respond(req, T.ogSvg(), { "content-type": "image/svg+xml" }, 200, CACHE_STATIC);

    return html("Not found", P.notFound(path), { noindex: true }, 404);
  });

/** Edge cache in front of `route`: Cache API hit → instant; miss → render + background put. */

export const cached = (req: Request, render: Effect.Effect<Response, unknown, any>, waitUntil: (p: Promise<unknown>) => void) =>
  Effect.gen(function* () {
    const url = new URL(req.url);
    const cacheable = (req.method === "GET" || req.method === "HEAD") && !url.pathname.startsWith("/search") && !req.headers.get("cookie");
    const cache = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : undefined;
    // Terminal clients get a different representation; key on it.
    // The build id is part of the key: a deploy must never serve HTML that points at the previous bundle.
    const key = new Request(`${url.origin}/__v/${BUILD}${url.pathname}${url.search}${isTerminal(req) ? (url.search ? "&" : "?") + "__t=1" : ""}`, { method: "GET" });
    if (cacheable && cache) {
      const hit = yield* Effect.promise(() => cache.match(key));
      if (hit) {
        const etag = hit.headers.get("etag");
        if (etag && req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: hit.headers });
        const h = new Headers(hit.headers);
        h.set("x-cache", "HIT");
        return new Response(req.method === "HEAD" ? null : hit.body, { status: hit.status, headers: h });
      }
    }
    const res = yield* render;
    if (cacheable && cache && res.status === 200 && res.body) {
      const [a, b] = res.body.tee();
      const h = new Headers(res.headers);
      h.set("x-cache", "MISS");
      waitUntil(cache.put(key, new Response(b, { status: 200, headers: res.headers })));
      return new Response(a, { status: 200, headers: h });
    }
    return res;
  });

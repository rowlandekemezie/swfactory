import type { QueryDatabaseClient } from "@alchemy.run/cloudflare/D1/QueryDatabase";
import * as Effect from "effect/Effect";
import { factoryScore } from "../domain/classify.ts";
import type { Carousel, Item, ItemImage, Kind } from "../domain/model.ts";
import { rehome, type Stored } from "../ingest/identity.ts";

interface Row {
  id: string;
  kind: Kind;
  title: string;
  url: string;
  source: string;
  author: string | null;
  summary: string;
  tags: string;
  published_at: number;
  ingested_at: number;
  relevance: number;
  points: number | null;
  comments: number | null;
  discuss_url: string | null;
  image?: string | null;
  image_kind?: string | null;
  image_caption?: string | null;
  image_credit?: string | null;
  link_fails?: number | null;
  slides?: string | null;
}

const parseSlides = (s: string | null | undefined): Carousel | null => {
  if (!s) return null;
  try {
    return JSON.parse(s) as Carousel;
  } catch {
    return null;
  }
};

/** `generic` marks a site-wide default preview: remembered so it is never picked again, never shown. */
const SHOWN = new Set(["figure", "og", "mark"]);

const toItem = (r: Row): Item => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  url: r.url,
  source: r.source,
  author: r.author,
  summary: r.summary,
  tags: JSON.parse(r.tags) as string[],
  publishedAt: r.published_at,
  ingestedAt: r.ingested_at,
  relevance: r.relevance,
  points: r.points,
  comments: r.comments,
  discussUrl: r.discuss_url,
  image: r.image && SHOWN.has(r.image_kind ?? "") ? { url: r.image, kind: r.image_kind as ItemImage["kind"], caption: r.image_caption ?? null, credit: r.image_credit ?? null } : null,
  dead: (r.link_fails ?? 0) >= 2,
  slides: parseSlides(r.slides),
});

const chunks = <T>(xs: ReadonlyArray<T>, n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, k) => xs.slice(k * n, k * n + n));

/** Lists never show a story whose link is gone; its page stays reachable by direct link. */
const LIVE = "items.link_fails < 2";

export type Ranked = Item & { score: number };
/**
 * Rank by factory score, then enforce diversity: at most two items per source (one per
 * release repo) before everything else, so one chatty repo can't take over the line.
 */
const rank = (items: Item[], now = Date.now()): Ranked[] => {
  const sorted = items.map((i) => ({ ...i, score: factoryScore(i, now) })).sort((a, b) => b.score - a.score || b.publishedAt - a.publishedAt);
  const seen = new Map<string, number>();
  const head: Ranked[] = [];
  const tail: Ranked[] = [];
  for (const i of sorted) {
    const n = seen.get(i.source) ?? 0;
    seen.set(i.source, n + 1);
    (n < (i.kind === "release" ? 1 : 2) ? head : tail).push(i);
  }
  return [...head, ...tail];
};

const BASE_COLS = "id, kind, title, url, source, author, summary, tags, published_at, ingested_at, relevance, points, comments, discuss_url";
const COLS = `${BASE_COLS}, image, image_kind, image_caption, image_credit, link_fails, slides`;

export interface FeedQuery {
  kind?: Kind | undefined;
  tag?: string | undefined;
  sort?: "hot" | "new" | undefined;
  limit?: number | undefined;
  /** Only these sources (the Following tab). */
  sources?: string[] | undefined;
  /** Newest first only: keep each repo's latest release and drop its older ones (the timeline). */
  latestReleaseOnly?: boolean | undefined;
}

export const makeItems = (db: QueryDatabaseClient) => {
  const feed = (q: FeedQuery) =>
    Effect.gen(function* () {
      const where: string[] = [LIVE];
      const binds: unknown[] = [];
      if (q.kind) where.push("kind = ?"), binds.push(q.kind);
      if (q.tag) where.push("EXISTS (SELECT 1 FROM json_each(items.tags) WHERE value = ?)"), binds.push(q.tag);
      if (q.sources?.length) where.push(`source IN (${q.sources.map(() => "?").join(",")})`), binds.push(...q.sources);
      const sql = `SELECT ${COLS} FROM items WHERE ${where.join(" AND ")} ORDER BY published_at DESC LIMIT ?`;
      const limit = q.limit ?? 60;
      const oneRelease = q.sort === "new" && !!q.latestReleaseOnly;
      const res = yield* db
        .prepare(sql)
        .bind(...binds, q.sort === "new" ? (oneRelease ? limit * 2 : limit) : 400)
        .all<Row>();
      const items = res.results.map(toItem);
      if (q.sort !== "new") return rank(items).slice(0, limit);
      const seen = new Set<string>();
      return items
        .filter((i) => i.kind !== "release" || !oneRelease || (!seen.has(i.source) && !!seen.add(i.source)))
        .slice(0, limit)
        .map((i) => ({ ...i, score: factoryScore(i) }));
    });

  const get = (id: string) =>
    db
      .prepare(`SELECT ${COLS} FROM items WHERE id = ?`)
      .bind(id)
      .first<Row>()
      .pipe(Effect.map((r) => (r ? { ...toItem(r), score: factoryScore(toItem(r)) } : null)));

  /** FTS5 search with bm25 ranking and highlighted snippets. */
  const search = (q: string, limit = 30) => {
    const terms = q
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s@.-]/gu, " ")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    if (!terms.length) return Effect.succeed([] as Array<Ranked & { snippet: string }>);
    const match = terms.map((t) => `"${t.replace(/"/g, "")}"*`).join(" ");
    return db
      .prepare(
        `SELECT ${COLS.split(", ").map((c) => "items." + c).join(", ")},
                snippet(items_fts, 1, '<mark>', '</mark>', '…', 18) AS snippet
         FROM items_fts JOIN items ON items.rowid = items_fts.rowid
         WHERE items_fts MATCH ? AND ${LIVE} ORDER BY bm25(items_fts, 4.0, 1.0, 2.0, 1.0) LIMIT ?`,
      )
      .bind(match, limit)
      .all<Row & { snippet: string }>()
      .pipe(Effect.map((r) => r.results.map((row) => ({ ...toItem(row), score: factoryScore(toItem(row)), snippet: row.snippet }))));
  };

  /** Items sharing the most tags with `item`, most recent first. */
  const related = (item: Item, limit = 6) =>
    item.tags.length === 0
      ? Effect.succeed([] as Ranked[])
      : db
          .prepare(
            `SELECT ${COLS}, (SELECT count(*) FROM json_each(items.tags) WHERE value IN (${item.tags.map(() => "?").join(",")})) AS overlap
             FROM items WHERE id != ? AND ${LIVE} ORDER BY overlap DESC, published_at DESC LIMIT ?`,
          )
          .bind(...item.tags, item.id, limit)
          .all<Row>()
          .pipe(Effect.map((r) => r.results.map((row) => ({ ...toItem(row), score: factoryScore(toItem(row)) }))));

  /** D1 takes at most 100 bound values per statement. */
  const known = (ids: ReadonlyArray<string>) =>
    Effect.forEach(chunks(ids, 90), (part) =>
      db
        .prepare(`SELECT id FROM items WHERE id IN (${part.map(() => "?").join(",")})`)
        .bind(...part)
        .all<{ id: string }>()
        .pipe(Effect.map((r) => r.results.map((x) => x.id))),
    ).pipe(Effect.map((r) => new Set(r.flat())));

  /** New RSS ids that are really a post we already have at an older address get that post's id (see `rehome`). */
  const settle = (items: ReadonlyArray<Item>) =>
    Effect.gen(function* () {
      const posts = items.filter((i) => i.id.startsWith("rss:"));
      if (posts.length === 0) return items;
      const have = yield* known(posts.map((i) => i.id));
      const fresh = posts.filter((i) => !have.has(i.id));
      if (fresh.length === 0) return items;
      const times = fresh.map((i) => i.publishedAt);
      const sources = [...new Set(fresh.map((i) => i.source))];
      const week = 7 * 864e5;
      const stored = yield* db
        .prepare(
          `SELECT id, source, title, url, published_at AS publishedAt FROM items
           WHERE kind = 'post' AND published_at BETWEEN ? AND ? AND source IN (${sources.map(() => "?").join(",")})
           ORDER BY ingested_at`,
        )
        .bind(Math.min(...times) - week, Math.max(...times) + week, ...sources)
        .all<Stored>();
      const homes = rehome(fresh, stored.results);
      const settled = new Map(fresh.map((i, n) => [i, homes[n]!]));
      return items.map((i) => settled.get(i) ?? i);
    });

  const upsertAll = (incoming: ReadonlyArray<Item>) =>
    incoming.length === 0
      ? Effect.succeed(0)
      : settle(incoming).pipe(Effect.flatMap((items) => db
          .batch(
            items.map((i) =>
              db
                .prepare(
                  `INSERT INTO items (${BASE_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT(id) DO UPDATE SET
                     points      = coalesce(excluded.points, items.points),
                     comments    = coalesce(excluded.comments, items.comments),
                     discuss_url = coalesce(excluded.discuss_url, items.discuss_url),
                     summary     = CASE WHEN items.summary = '' OR items.kind = 'release' THEN excluded.summary ELSE items.summary END,
                     author      = CASE WHEN items.kind = 'release' THEN excluded.author ELSE items.author END,
                     relevance   = max(items.relevance, excluded.relevance),
                     tags        = CASE WHEN length(excluded.tags) > length(items.tags) THEN excluded.tags ELSE items.tags END`,
                )
                .bind(
                  i.id, i.kind, i.title, i.url, i.source, i.author, i.summary, JSON.stringify(i.tags),
                  i.publishedAt, i.ingestedAt, i.relevance, i.points, i.comments, i.discussUrl,
                ),
            ),
          )),
          Effect.map(() => incoming.length));

  const count = db.prepare("SELECT count(*) AS n FROM items").first<{ n: number }>().pipe(Effect.map((r) => r?.n ?? 0));

  const stats = Effect.gen(function* () {
    const kinds = yield* db.prepare(`SELECT kind, count(*) AS n FROM items WHERE ${LIVE} GROUP BY kind`).all<{ kind: Kind; n: number }>();
    const tags = yield* db
      .prepare(`SELECT value AS tag, count(*) AS n FROM items, json_each(items.tags) WHERE ${LIVE} GROUP BY value ORDER BY n DESC`)
      .all<{ tag: string; n: number }>();
    const week = yield* db
      .prepare("SELECT count(*) AS n FROM items WHERE published_at > ?")
      .bind(Date.now() - 7 * 864e5)
      .first<{ n: number }>();
    const last = yield* db.prepare("SELECT max(finished_at) AS t FROM ingest_runs").first<{ t: number | null }>();
    const day = yield* db
      .prepare(`SELECT count(*) AS n, count(DISTINCT source) AS s FROM items WHERE published_at > ? AND ${LIVE}`)
      .bind(Date.now() - 864e5)
      .first<{ n: number; s: number }>();
    const carousels = yield* db.prepare(`SELECT count(*) AS n FROM items WHERE slides LIKE '{%' AND ${LIVE}`).first<{ n: number }>();
    const weekTags = yield* db
      .prepare(`SELECT value AS tag, count(*) AS n FROM items, json_each(items.tags) WHERE published_at > ? AND ${LIVE} GROUP BY value ORDER BY n DESC LIMIT 6`)
      .bind(Date.now() - 7 * 864e5)
      .all<{ tag: string; n: number }>();
    return {
      kinds: Object.fromEntries(kinds.results.map((k) => [k.kind, k.n])) as Partial<Record<Kind, number>>,
      tags: tags.results,
      week: week?.n ?? 0,
      lastIngest: last?.t ?? null,
      day: day?.n ?? 0,
      daySources: day?.s ?? 0,
      carousels: carousels?.n ?? 0,
      weekTags: weekTags.results,
    };
  });

  const runs = (limit = 40) =>
    db
      .prepare("SELECT source, ok, fetched, kept, ms, error, started_at, finished_at FROM ingest_runs ORDER BY id DESC LIMIT ?")
      .bind(limit)
      .all<{ source: string; ok: number; fetched: number; kept: number; ms: number; error: string | null; started_at: number; finished_at: number }>()
      .pipe(Effect.map((r) => r.results));

  const recordRun = (r: { source: string; ok: boolean; fetched: number; kept: number; ms: number; error: string | null; startedAt: number }) =>
    db
      .prepare("INSERT INTO ingest_runs (started_at, finished_at, source, ok, fetched, kept, ms, error) VALUES (?,?,?,?,?,?,?,?)")
      .bind(r.startedAt, r.startedAt + r.ms, r.source, r.ok ? 1 : 0, r.fetched, r.kept, r.ms, r.error)
      .run();

  const pruneRuns = db.prepare("DELETE FROM ingest_runs WHERE id NOT IN (SELECT id FROM ingest_runs ORDER BY id DESC LIMIT 500)").run();

  /** Items still waiting for a picture, newest first; transient failures wait a day. */
  const picturePending = (limit: number, now = Date.now()) =>
    db
      .prepare("SELECT id, kind, url FROM items WHERE image IS NULL AND (image_checked_at IS NULL OR image_checked_at < ?) ORDER BY published_at DESC LIMIT ?")
      .bind(now - 864e5, limit)
      .all<{ id: string; kind: string; url: string }>()
      .pipe(Effect.map((r) => r.results));

  /** Store a picture, or none with the reason (kept in image_caption, never shown). */
  const setPicture = (id: string, p: ItemImage | null, reason: string | null = null) =>
    db
      .prepare("UPDATE items SET image = ?, image_kind = ?, image_caption = ?, image_credit = ?, image_checked_at = ? WHERE id = ?")
      .bind(p?.url ?? "", p?.kind ?? null, p ? p.caption : reason, p?.credit ?? null, Date.now(), id)
      .run();

  const deferPicture = (id: string) => db.prepare("UPDATE items SET image_checked_at = ? WHERE id = ?").bind(Date.now(), id).run();

  /**
   * A publisher preview shared by several pages is a site-wide default (a logo card), not this
   * page's picture. Clear every use of it.
   */
  const dropSharedPreviews = db
    .prepare(
      `UPDATE items SET image_kind = 'generic' WHERE image_kind = 'og' AND image IN
         (SELECT image FROM items WHERE image_kind IN ('og', 'generic') GROUP BY image HAVING count(*) > 1)`,
    )
    .run();

  const pictureOf = (id: string) =>
    db
      .prepare("SELECT image, image_kind FROM items WHERE id = ?")
      .bind(id)
      .first<{ image: string | null; image_kind: string | null }>()
      .pipe(Effect.map((r) => (r?.image && SHOWN.has(r.image_kind ?? "") ? { url: r.image, kind: r.image_kind as ItemImage["kind"] } : null)));

  /** Recent papers with figures, for the home shelf. */
  const figures = (limit = 10) =>
    db
      .prepare(`SELECT ${COLS} FROM items WHERE image_kind = 'figure' AND image != '' AND ${LIVE} ORDER BY published_at DESC LIMIT ?`)
      .bind(limit)
      .all<Row>()
      .pipe(Effect.map((r) => r.results.map((row) => ({ ...toItem(row), score: factoryScore(toItem(row)) }))));

  /**
   * Links due a check, publisher posts first, then newest: never checked, failed once an hour ago (confirm before hiding),
   * or last checked a week ago. Hacker News discussion pages are skipped; they are the source itself.
   */
  const linkPending = (limit: number, now = Date.now()) =>
    db
      .prepare(
        `SELECT id, url FROM items
         WHERE kind IN ('post', 'discussion') AND url NOT LIKE 'https://news.ycombinator.com/%'
           AND (link_checked_at IS NULL OR (link_fails = 1 AND link_checked_at < ?) OR link_checked_at < ?)
         ORDER BY link_checked_at IS NOT NULL, kind = 'post' DESC, published_at DESC LIMIT ?`,
      )
      .bind(now - 3_600_000, now - 7 * 864e5, limit)
      .all<{ id: string; url: string }>()
      .pipe(Effect.map((r) => r.results));

  const setLink = (id: string, v: { status: number; dead: boolean; moved: string | null }, now = Date.now()) =>
    db
      .prepare(
        `UPDATE items SET link_status = ?, link_checked_at = ?, url = coalesce(?, url),
           link_fails = CASE WHEN ? THEN link_fails + 1 ELSE 0 END
         WHERE id = ?`,
      )
      .bind(v.status, now, v.moved, v.dead ? 1 : 0, id)
      .run();

  /** Live items from the last `hours`, newest first: the raw material for the stories tray. */
  const recent = (hours: number, limit = 120) =>
    db
      .prepare(`SELECT ${COLS} FROM items WHERE published_at > ? AND ${LIVE} ORDER BY published_at DESC LIMIT ?`)
      .bind(Date.now() - hours * 3_600_000, limit)
      .all<Row>()
      .pipe(Effect.map((r) => r.results.map((row) => ({ ...toItem(row), score: factoryScore(toItem(row)) }))));

  /** The busiest sources of the last month, for "sources to follow". */
  const topSources = (limit = 8) =>
    db
      .prepare(`SELECT source, kind, min(url) AS url, count(*) AS n, max(published_at) AS last FROM items WHERE published_at > ? AND ${LIVE} GROUP BY source ORDER BY n DESC LIMIT ?`)
      .bind(Date.now() - 30 * 864e5, limit)
      .all<{ source: string; kind: Kind; url: string; n: number; last: number }>()
      .pipe(Effect.map((r) => r.results));

  /** Whether any story links to this GitHub account: we only serve avatars for owners we list. */
  const linksToOwner = (login: string) =>
    db
      .prepare("SELECT 1 AS y FROM items WHERE url LIKE ? OR url LIKE ? OR source LIKE ? LIMIT 1")
      .bind(`https://github.com/${login}/%`, `https://${login}.github.io/%`, `${login}/%`)
      .first<{ y: number }>()
      .pipe(Effect.map((r) => !!r));

  /** Of these ids, the ones still waiting for a carousel; failed attempts wait an hour. */
  const carouselPending = (ids: string[], now = Date.now()) =>
    ids.length === 0
      ? Effect.succeed([] as string[])
      : db
          .prepare(`SELECT id FROM items WHERE id IN (${ids.map(() => "?").join(",")}) AND slides IS NULL AND (slides_at IS NULL OR slides_at < ?)`)
          .bind(...ids, now - 3_600_000)
          .all<{ id: string }>()
          .pipe(Effect.map((r) => new Set(r.results.map((x) => x.id))), Effect.map((s) => ids.filter((id) => s.has(id))));

  /** Store a carousel, or '' with the reason it was not made; `null` only records the attempt. */
  const setSlides = (id: string, c: Carousel | "" | null, note: string | null = null) =>
    db
      .prepare("UPDATE items SET slides = CASE WHEN ? IS NULL THEN slides ELSE ? END, slides_at = ?, slides_note = ? WHERE id = ?")
      .bind(c === null ? null : 1, c === null ? null : c === "" ? "" : JSON.stringify(c), Date.now(), note, id)
      .run();

  return { feed, get, search, related, upsertAll, count, stats, runs, recordRun, pruneRuns, picturePending, setPicture, deferPicture, dropSharedPreviews, pictureOf, figures, linkPending, setLink, recent, topSources, linksToOwner, carouselPending, setSlides };
};

export type Items = ReturnType<typeof makeItems>;

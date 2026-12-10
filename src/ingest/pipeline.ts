import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { classify, isRelevant, titleOnTopic } from "../domain/classify.ts";
import type { Item } from "../domain/model.ts";
import type { Items } from "../db/items.ts";
import { findPicture, type Target } from "./images.ts";
import { makeCarousel, type Run } from "./carousel.ts";
import { checkLink } from "./links.ts";
import { ALL_SOURCES, type Raw, type Source } from "./sources.ts";

export class FetchError extends Data.TaggedError("FetchError")<{ readonly url: string; readonly reason: string }> {}

const UA = "swfactory.org-ingest/1.0 (+https://swfactory.org/about)";

export const fetchText = (url: string) =>
  Effect.tryPromise({
    try: async (signal) => {
      const res = await fetch(url, {
        signal,
        headers: { "user-agent": UA, accept: "application/atom+xml, application/rss+xml, application/json, text/xml;q=0.9, */*;q=0.5" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    },
    catch: (e) => new FetchError({ url, reason: e instanceof Error ? e.message : String(e) }),
  }).pipe(
    Effect.timeout("12 seconds"),
    // A 4xx (other than timeouts and rate limits) won't change on retry; don't spend subrequests on it.
    Effect.retry({ times: 2, schedule: Schedule.exponential("400 millis"), while: (e) => !("reason" in e && /^HTTP 4(?!08|29)\d\d/.test(String(e.reason))) }),
  );

/** Classify, gate on relevance, and normalize into storable items. */
export const refine = (raws: ReadonlyArray<Raw>, now = Date.now()): Item[] =>
  raws.flatMap((r) => {
    const c = classify(r.title, r.summary);
    if (!r.trusted && !isRelevant(c)) return [];
    // A discussion's title is what people read and vote on; the body alone can't make it on-topic.
    if (!r.trusted && r.kind === "discussion" && !titleOnTopic(r.title)) return [];
    const { trusted: _t, ...rest } = r;
    return [{ ...rest, tags: c.tags.length ? c.tags : ["tooling"], relevance: Math.max(c.relevance, r.trusted ? (r.kind === "release" ? 2.5 : 4) : 0), ingestedAt: now }];
  });

export interface SourceReport {
  source: string;
  ok: boolean;
  fetched: number;
  kept: number;
  ms: number;
  error: string | null;
}

const runSource = (items: Items, s: Source) =>
  Effect.gen(function* () {
    const startedAt = Date.now();
    const report = yield* fetchText(s.url).pipe(
      Effect.flatMap((body) => Effect.try({ try: () => s.parse(body), catch: (e) => new FetchError({ url: s.url, reason: `parse: ${String(e)}` }) })),
      Effect.flatMap((raws) => {
        const kept = refine(raws);
        return items.upsertAll(kept).pipe(Effect.map(() => ({ ok: true, fetched: raws.length, kept: kept.length, error: null })));
      }),
      Effect.catch((e) => Effect.succeed({ ok: false, fetched: 0, kept: 0, error: "reason" in e ? String(e.reason) : String(e) })),
    );
    const ms = Date.now() - startedAt;
    yield* items.recordRun({ source: s.name, startedAt, ms, ...report });
    return { source: s.name, ms, ...report } satisfies SourceReport;
  });

/** Fetch every source with bounded concurrency; one bad feed never sinks the run. */
export const ingestAll = (items: Items, sources: ReadonlyArray<Source> = ALL_SOURCES) =>
  Effect.forEach(sources, (s) => runSource(items, s), { concurrency: 6 }).pipe(
    Effect.tap(() => items.pruneRuns),
    Effect.withSpan("ingest.all"),
  );

export interface PictureReport {
  looked: number;
  found: number;
  none: number;
  retry: number;
}

/**
 * Give recent items a picture. Runs on its own cron (every 10 minutes) so the feed fetch keeps its
 * subrequest budget: at most ~4 papers (arXiv asks for a request every 3 seconds)
 * and ~10 pages per run, newest first. Older items backfill over successive runs.
 */
export const enrichPictures = (items: Items, budget = { papers: 4, pages: 10 }) =>
  Effect.gen(function* () {
    const pending = yield* items.picturePending(80);
    const marks = pending.filter((p) => p.kind === "release");
    const papers = pending.filter((p) => p.kind === "paper").slice(0, budget.papers);
    const pages = pending.filter((p) => p.kind === "post" || p.kind === "discussion").slice(0, budget.pages);
    const report: PictureReport = { looked: 0, found: 0, none: 0, retry: 0 };
    const settle = (t: Target) =>
      findPicture(t).pipe(
        Effect.flatMap((p) => {
          report.looked++;
          if (p === "retry") return report.retry++, items.deferPicture(t.id);
          if ("none" in p) return report.none++, items.setPicture(t.id, null, p.none);
          report.found++;
          return items.setPicture(t.id, p);
        }),
        Effect.catch(() => Effect.void),
      );
    yield* Effect.forEach(marks, settle, { concurrency: 8, discard: true });
    yield* Effect.forEach(pages, settle, { concurrency: 4, discard: true });
    yield* Effect.forEach(papers, (t, n) => (n ? Effect.sleep("3 seconds") : Effect.void).pipe(Effect.andThen(settle(t))), { discard: true });
    yield* items.dropSharedPreviews;
    return report;
  }).pipe(Effect.withSpan("ingest.pictures"));

export interface LinkReport {
  checked: number;
  ok: number;
  moved: number;
  dead: number;
  unsure: number;
}

/**
 * Check that stories still lead somewhere. Own cron, ~12 links a run (each may take two requests,
 * plus redirects), so it never competes with the feed or the pictures for subrequests.
 */
export const checkLinks = (items: Items, budget = 12) =>
  Effect.gen(function* () {
    const due = yield* items.linkPending(budget);
    const report: LinkReport = { checked: 0, ok: 0, moved: 0, dead: 0, unsure: 0 };
    yield* Effect.forEach(
      due,
      (d) =>
        checkLink(d.url).pipe(
          Effect.tap((v) => {
            report.checked++;
            if (v.dead) report.dead++;
            else if (v.moved) report.moved++;
            else if (v.status >= 200 && v.status < 400) report.ok++;
            else report.unsure++;
            return items.setLink(d.id, v);
          }),
          Effect.catch(() => Effect.void),
        ),
      { concurrency: 4, discard: true },
    );
    return report;
  }).pipe(Effect.withSpan("ingest.links"));

export interface CarouselReport {
  tried: number;
  made: number;
  none: number;
  retry: number;
  notes: string[];
}

/**
 * Write carousels for the stories people are most likely to see: the top of the hot feed and the
 * newest arrivals, a few per run. Each one costs a page fetch and one model call.
 */
export const makeCarousels = <R>(items: Items, run: Run<R>, budget = 8) =>
  Effect.gen(function* () {
    const hot = yield* items.feed({ limit: 80 });
    const fresh = yield* items.feed({ sort: "new", limit: 40 });
    const byId = new Map([...fresh, ...hot].filter((i) => i.kind !== "release").map((i) => [i.id, i]));
    const due = (yield* items.carouselPending([...byId.keys()])).slice(0, budget);
    const report: CarouselReport = { tried: 0, made: 0, none: 0, retry: 0, notes: [] };
    yield* Effect.forEach(
      due,
      (id) =>
        makeCarousel(byId.get(id)!, run).pipe(
          Effect.flatMap((o) => {
            report.tried++;
            if (o.tag === "made") return report.made++, items.setSlides(id, o.carousel, o.note ?? null);
            report.notes.push(`${id}: ${o.why}`);
            if (o.tag === "none") return report.none++, items.setSlides(id, "", o.why);
            return report.retry++, items.setSlides(id, null, o.why);
          }),
          Effect.catch(() => Effect.void),
        ),
      { concurrency: 2, discard: true },
    );
    return report;
  }).pipe(Effect.withSpan("ingest.carousels"));

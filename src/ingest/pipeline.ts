import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { classify, isRelevant } from "../domain/classify.ts";
import type { Item } from "../domain/model.ts";
import type { Items } from "../db/items.ts";
import { ALL_SOURCES, type Raw, type Source } from "./sources.ts";

export class FetchError extends Data.TaggedError("FetchError")<{ readonly url: string; readonly reason: string }> {}

const UA = "swfactory.xyz-ingest/1.0 (+https://swfactory.xyz/about)";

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
    Effect.retry({ times: 2, schedule: Schedule.exponential("400 millis") }),
  );

/** Classify, gate on relevance, and normalize into storable items. */
export const refine = (raws: ReadonlyArray<Raw>, now = Date.now()): Item[] =>
  raws.flatMap((r) => {
    const c = classify(r.title, r.summary);
    if (!r.trusted && !isRelevant(c)) return [];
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

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { cached, ensureSeeded, route } from "./app.ts";
import { isImagePath, serveImage } from "./img.ts";
import { makeItems } from "./db/items.ts";
import { checkLinks, enrichPictures, ingestAll } from "./ingest/pipeline.ts";

/** D1: items + FTS5 index + ingestion telemetry. */
export const DB = Cloudflare.D1.Database("DB", { migrations: "./migrations" });

export default Cloudflare.Worker(
  "Web",
  {
    main: import.meta.url,
    // Hashed client bundles are served straight from the asset layer;
    // every other path falls through to the Worker.
    assets: "./public",
    observability: { enabled: true },
    // Custom domain (the zone must already be on your Cloudflare account).
    // Set SWF_DOMAIN=swfactory.xyz at deploy time; leave unset for workers.dev only.
    ...(globalThis.process?.env?.SWF_DOMAIN ? { domain: globalThis.process.env.SWF_DOMAIN } : {}),
  },
  Effect.gen(function* () {
    const db = yield* Cloudflare.D1.QueryDatabase(DB);
    const items = makeItems(db);
    // Cloudflare Images: resizes pictures for the feed, stories and share cards (Sharp under `alchemy dev`).
    const images = yield* Cloudflare.Images.Images("IMAGES");

    // Restock the line every 30 minutes.
    yield* Cloudflare.Workers.cron("*/30 * * * *", () =>
      ensureSeeded(items).pipe(
        Effect.andThen(ingestAll(items)),
        Effect.tap((reports) =>
          Effect.log(`ingest: ${reports.filter((r) => r.ok).length}/${reports.length} ok, kept ${reports.reduce((a, r) => a + r.kept, 0)}`),
        ),
      ),
    );

    // Pictures on their own schedule, between feed runs, with their own subrequest budget.
    yield* Cloudflare.Workers.cron("5-59/10 * * * *", () =>
      enrichPictures(items).pipe(Effect.tap((r) => Effect.log(`pictures: looked ${r.looked}, found ${r.found}, none ${r.none}, retry ${r.retry}`))),
    );

    // Link health, offset from the other two so each run has its own subrequest budget.
    yield* Cloudflare.Workers.cron("8-59/10 * * * *", () =>
      checkLinks(items).pipe(Effect.tap((r) => Effect.log(`links: checked ${r.checked}, ok ${r.ok}, moved ${r.moved}, dead ${r.dead}, unsure ${r.unsure}`))),
    );

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const src = request.source as unknown;
        const req =
          src instanceof Request
            ? src
            : new Request(new URL(request.url, "http://localhost").toString(), { method: request.method, headers: request.headers as unknown as HeadersInit });
        const url = new URL(req.url);

        // Local-only manual trigger for the ingest pipeline.
        if (url.pathname === "/__ingest" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
          yield* ensureSeeded(items);
          const reports = yield* ingestAll(items);
          return yield* HttpServerResponse.json(reports);
        }
        if (url.pathname === "/__pictures" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
          return yield* HttpServerResponse.json(yield* enrichPictures(items));
        }
        if (url.pathname === "/__links" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
          return yield* HttpServerResponse.json(yield* checkLinks(items));
        }

        const pending: Promise<unknown>[] = [];
        const render = isImagePath(url.pathname) ? serveImage(req, items, images.raw) : route(req, items);
        const res = yield* cached(req, render, (p) => void pending.push(p));
        if (pending.length) yield* Cloudflare.waitUntil(Effect.promise(() => Promise.all(pending)));
        return HttpServerResponse.fromWeb(res);
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("request failed", cause).pipe(
            Effect.as(HttpServerResponse.text("The line jammed. Try again in a moment.", { status: 500 })),
          ),
        ),
      ),
    };
  }).pipe(Effect.provide([Cloudflare.D1.QueryDatabaseBinding, Cloudflare.Images.ImagesBinding, Cloudflare.Workers.CronEventSourceLive])),
);

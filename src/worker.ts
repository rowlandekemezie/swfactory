import * as Cloudflare from "@alchemy.run/cloudflare";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { isPosthogPath, proxyPosthog } from "./analytics.ts";
import { cached, ensureSeeded, route } from "./app.ts";
import { isImagePath, serveImage } from "./img.ts";
import { makeItems } from "./db/items.ts";
import { MODELS, SCHEMA, type Run } from "./ingest/carousel.ts";
import { checkLinks, enrichPictures, ingestAll, makeCarousels } from "./ingest/pipeline.ts";

/** The workers.dev copy stays up (handy for checks) but search engines index only the real domain. */
const noindex = (res: Response) => {
  const out = new Response(res.body, res);
  out.headers.set("x-robots-tag", "noindex");
  return out;
};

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
    // Custom domain (the zone must already be on your Cloudflare account). www is attached too and
    // the Worker 301s it to the bare domain, so deploys need no zone redirect-rule permission.
    // Set SWF_DOMAIN=swfactory.org at deploy time; leave unset for workers.dev only.
    ...(globalThis.process?.env?.SWF_DOMAIN
      ? { domain: { name: globalThis.process.env.SWF_DOMAIN, aliases: [`www.${globalThis.process.env.SWF_DOMAIN}`] } }
      : {}),
  },
  Effect.gen(function* () {
    const db = yield* Cloudflare.D1.QueryDatabase(DB);
    const items = makeItems(db);
    // Cloudflare Images: resizes pictures for the feed, stories and share cards (Sharp under `alchemy dev`).
    const images = yield* Cloudflare.Images.Images("IMAGES");
    // Workers AI writes the carousels. JSON mode keeps the reply to the schema the validator expects.
    const ai = yield* Cloudflare.Workers.AI();
    // Models are tried in order; the reasons earlier ones were skipped travel with the reply.
    const call = (m: (typeof MODELS)[number], messages: Parameters<Run>[0]) =>
      ai.run(m.id as keyof AiModels, {
        messages,
        response_format: { type: "json_schema", json_schema: SCHEMA },
        max_tokens: 1500,
        temperature: 0.3,
        ...m.opts,
      } as never);
    const run: Run<RuntimeContext> = (messages) => {
      const attempt = (k: number, skipped: string[]): ReturnType<Run<RuntimeContext>> =>
        call(MODELS[k]!, messages).pipe(
          Effect.map((output) => ({ model: MODELS[k]!.id, output, ...(skipped.length ? { note: skipped.join("; ") } : {}) })),
          Effect.catch((e) => {
            const why = `${MODELS[k]!.id.split("/").pop()}: ${String((e as { message?: string })?.message ?? e).slice(0, 140)}`;
            return k + 1 < MODELS.length ? attempt(k + 1, [...skipped, why]) : Effect.fail(new Error([...skipped, why].join("; ")));
          }),
        );
      return attempt(0, []);
    };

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

    // Carousels, a few per run, between the other jobs.
    yield* Cloudflare.Workers.cron("2-59/10 * * * *", () =>
      makeCarousels(items, run).pipe(Effect.tap((r) => Effect.log(`carousels: tried ${r.tried}, made ${r.made}, none ${r.none}, retry ${r.retry}${r.notes.length ? ` · ${r.notes.join(" | ")}` : ""}`))),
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

        // One canonical host: www.swfactory.org → swfactory.org, path and query kept.
        if (url.hostname.startsWith("www.")) {
          url.hostname = url.hostname.slice(4);
          return HttpServerResponse.fromWeb(Response.redirect(url.toString(), 301));
        }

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
        if (url.pathname === "/__carousels" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
          return yield* HttpServerResponse.json(yield* makeCarousels(items, run, Number(url.searchParams.get("n")) || 2));
        }

        // PostHog through our own origin: never cached, any method.
        if (isPosthogPath(url.pathname)) return HttpServerResponse.fromWeb(yield* Effect.promise(() => proxyPosthog(req)));

        const pending: Promise<unknown>[] = [];
        const render = isImagePath(url.pathname) ? serveImage(req, items, images.raw) : route(req, items);
        const res = yield* cached(req, render, (p) => void pending.push(p));
        if (pending.length) yield* Cloudflare.waitUntil(Effect.promise(() => Promise.all(pending)));
        return HttpServerResponse.fromWeb(url.hostname.endsWith(".workers.dev") ? noindex(res) : res);
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("request failed", cause).pipe(
            Effect.as(HttpServerResponse.text("The line jammed. Try again in a moment.", { status: 500 })),
          ),
        ),
      ),
    };
  }).pipe(Effect.provide([Cloudflare.D1.QueryDatabaseBinding, Cloudflare.Images.ImagesBinding, Cloudflare.Workers.AIBinding, Cloudflare.Workers.CronEventSourceLive])),
);

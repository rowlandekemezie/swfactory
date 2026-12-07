import type * as cf from "@cloudflare/workers-types";
import * as Effect from "effect/Effect";
import type { Items } from "./db/items.ts";
import type { Item } from "./domain/model.ts";
import { fnv1a } from "./ingest/sources.ts";

/**
 * /img/<item id>/<width>.<webp|jpg>?v=<hash>
 *
 * Pictures are fetched from their source once, resized by Cloudflare Images,
 * and served from our origin with immutable caching. Only pictures stored by
 * ingestion can be requested, so this is not an open proxy.
 */
export const WIDTHS = [96, 240, 480, 960, 1200] as const;
const IMG_RE = /^\/img\/([^/]+)\/(\d+)\.(webp|jpg)$/;
const UA = "swfactory.xyz-images/1.0 (+https://swfactory.xyz/about)";
const MAX_BYTES = 15_000_000;

export const isImagePath = (path: string) => path.startsWith("/img/");

export const imgUrl = (i: Pick<Item, "id" | "image">, w: (typeof WIDTHS)[number], ext: "webp" | "jpg" = "webp") =>
  i.image ? `/img/${encodeURIComponent(i.id)}/${w}.${ext}?v=${fnv1a(i.image.url)}` : "";

const IMMUTABLE = "public, max-age=31536000, immutable";
const notFound = () =>
  new Response("No picture", { status: 404, headers: { "content-type": "text/plain", "cache-control": "public, max-age=600", "x-content-type-options": "nosniff" } });

export const serveImage = (req: Request, items: Items, binding: Effect.Effect<cf.ImagesBinding, never, any>) =>
  Effect.gen(function* () {
    const url = new URL(req.url);
    const m = IMG_RE.exec(url.pathname);
    if (!m) return notFound();
    const w = Number(m[2]);
    if (!(WIDTHS as readonly number[]).includes(w)) return notFound();
    const jpg = m[3] === "jpg";
    const pic = yield* items.pictureOf(decodeURIComponent(m[1]!));
    if (!pic) return notFound();

    const upstream = yield* Effect.promise(() =>
      fetch(pic.url, { headers: { "user-agent": UA, accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(10_000) }).catch(() => null),
    );
    const type = upstream?.headers.get("content-type") ?? "";
    if (!upstream?.ok || !/^image\/(png|jpe?g|webp|gif|avif)/i.test(type) || Number(upstream.headers.get("content-length") ?? 0) > MAX_BYTES) {
      upstream?.body?.cancel().catch(() => {});
      return notFound();
    }
    const bytes = yield* Effect.promise(() => upstream.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return notFound();

    // The version in the URL pins the bytes: a different picture gets a different URL.
    const cache = url.searchParams.get("v") === fnv1a(pic.url) ? IMMUTABLE : "public, max-age=3600";
    const headers = { "cache-control": cache, "x-content-type-options": "nosniff", "access-control-allow-origin": "*" };

    const images = yield* binding;
    const out = yield* Effect.tryPromise(async () => {
      const stream = new Blob([bytes]).stream() as unknown as cf.ReadableStream<Uint8Array>;
      const result = await images
        .input(stream)
        .transform({ width: w, fit: "scale-down" })
        // Figures are often transparent PNGs drawn for white paper; keep them on white.
        .output({ format: jpg ? "image/jpeg" : "image/webp", quality: jpg ? 84 : 80, ...(jpg || pic.kind === "figure" ? { background: "#ffffff" } : {}) });
      return result.response() as unknown as Response;
    }).pipe(Effect.option);

    if (out._tag === "Some" && out.value.ok) {
      return new Response(out.value.body, { headers: { ...headers, "content-type": jpg ? "image/jpeg" : "image/webp" } });
    }
    // Transformation unavailable (quota, unsupported input): serve the original rather than nothing.
    return new Response(bytes, { headers: { ...headers, "content-type": type, "cache-control": "public, max-age=86400" } });
  });

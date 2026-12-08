import type * as cf from "@cloudflare/workers-types";
import * as Effect from "effect/Effect";
import type { Items } from "./db/items.ts";
import type { Item } from "./domain/model.ts";
import { fnv1a } from "./ingest/sources.ts";
import { isLogin, STATIC_LOGINS } from "./render/people.ts";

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

export const isImagePath = (path: string) => path.startsWith("/img/") || path.startsWith("/av/");
const AV_RE = /^\/av\/([A-Za-z0-9-]{1,39})\.webp$/;

export const imgUrl = (i: Pick<Item, "id" | "image">, w: (typeof WIDTHS)[number], ext: "webp" | "jpg" = "webp") =>
  i.image ? `/img/${encodeURIComponent(i.id)}/${w}.${ext}?v=${fnv1a(i.image.url)}` : "";

const IMMUTABLE = "public, max-age=31536000, immutable";
const notFound = () =>
  new Response("No picture", { status: 404, headers: { "content-type": "text/plain", "cache-control": "public, max-age=600", "x-content-type-options": "nosniff" } });

/**
 * /av/<login>.webp: a GitHub profile picture at 128px, for post avatars. Served only for the
 * accounts we list and for owners of repos our stories link to; anything else is a 404 and
 * the page shows a monogram.
 */
const serveAvatar = (req: Request, items: Items, binding: Effect.Effect<cf.ImagesBinding, never, any>) =>
  Effect.gen(function* () {
    const login = AV_RE.exec(new URL(req.url).pathname)?.[1];
    if (!login || !isLogin(login)) return notFound();
    const known = STATIC_LOGINS.has(login.toLowerCase()) || (yield* items.linksToOwner(login).pipe(Effect.orElseSucceed(() => false)));
    if (!known) return notFound();
    const upstream = yield* Effect.promise(() =>
      fetch(`https://github.com/${login}.png?size=256`, { headers: { "user-agent": UA, accept: "image/png,image/jpeg,image/*;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(8000) }).catch(() => null),
    );
    const type = upstream?.headers.get("content-type") ?? "";
    if (!upstream?.ok || !/^image\//i.test(type)) {
      upstream?.body?.cancel().catch(() => {});
      return notFound();
    }
    const bytes = yield* Effect.promise(() => upstream.arrayBuffer());
    if (bytes.byteLength > 2_000_000) return notFound();
    const headers = { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000", "x-content-type-options": "nosniff" };
    const images = yield* binding;
    const out = yield* Effect.tryPromise(async () => {
      const stream = new Blob([bytes]).stream() as unknown as cf.ReadableStream<Uint8Array>;
      const result = await images.input(stream).transform({ width: 128, height: 128, fit: "cover" }).output({ format: "image/webp", quality: 82 });
      return result.response() as unknown as Response;
    }).pipe(Effect.option);
    if (out._tag === "Some" && out.value.ok) return new Response(out.value.body, { headers: { ...headers, "content-type": "image/webp" } });
    return new Response(bytes, { headers: { ...headers, "content-type": type } });
  });

export const serveImage = (req: Request, items: Items, binding: Effect.Effect<cf.ImagesBinding, never, any>) =>
  Effect.gen(function* () {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/av/")) return yield* serveAvatar(req, items, binding);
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

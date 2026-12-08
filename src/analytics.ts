/**
 * PostHog, served from our own origin under /ph: content blockers that block analytics hosts
 * don't drop events, and the page's CSP stays 'self'.
 *
 * The project key is public by design (it ships in every page). Pages load analytics only when
 * served from SITE.origin, so local dev, workers.dev and forks send nothing. An empty key turns
 * analytics off everywhere: no script, no proxy, no events. Forking? Put your own key here.
 */
export const POSTHOG = {
  key: "phc_pizXMBEAeRwaeJxosjXnTrRncbY7ZiSGy3rG6Y5t7Fpa",
  /** The PostHog cloud the project lives in. */
  region: "eu" as "us" | "eu",
};
export const PH_PREFIX = "/ph";

export const analyticsOn = () => POSTHOG.key.length > 0;
export const isPosthogPath = (path: string) => path === PH_PREFIX || path.startsWith(`${PH_PREFIX}/`);

/** Where a /ph request goes: static assets to the assets host, everything else to ingestion. */
export const posthogTarget = (u: URL) => {
  const path = u.pathname.slice(PH_PREFIX.length) || "/";
  const host = path.startsWith("/static/") ? `${POSTHOG.region}-assets.i.posthog.com` : `${POSTHOG.region}.i.posthog.com`;
  return `https://${host}${path}${u.search}`;
};

/** Forward to PostHog with the reader's IP (for country only) and none of our cookies. */
export const proxyPosthog = async (req: Request): Promise<Response> => {
  if (!analyticsOn()) return new Response("Not found", { status: 404 });
  const headers = new Headers(req.headers);
  headers.delete("cookie");
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) headers.set("x-forwarded-for", ip);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const res = await fetch(posthogTarget(new URL(req.url)), { method: req.method, headers, body: hasBody ? req.body : null, redirect: "manual" });
  const out = new Headers(res.headers);
  out.delete("set-cookie");
  return new Response(res.body, { status: res.status, headers: out });
};

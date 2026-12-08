import * as Effect from "effect/Effect";

/**
 * Link health. Every story we list sends readers somewhere; this checks that the
 * somewhere still exists. A link counts as dead on 404/410, or when a deep link
 * redirects to the site's home page (a "soft 404"). One dead check is not enough
 * to hide an item: it is checked again an hour later, and hidden only if that
 * check agrees. Moved links are followed and stored at their new address.
 */
const UA = "Mozilla/5.0 (compatible; swfactory.org-links/1.0; +https://swfactory.org/about)";
const GONE = new Set([404, 410]);
const AUTH_WALL = /\/(login|log-in|signin|sign-in|signup|auth|oauth|consent|captcha|challenge|account)(\/|$|\?)|\/m\/global-identity/i;

/** Tracking parameters and fragments never change what a page is. */
export const cleanUrl = (u: string) => {
  try {
    const url = new URL(u);
    url.hash = "";
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|ref$|source$)/.test(k)) url.searchParams.delete(k);
    return url.toString();
  } catch {
    return u;
  }
};

/** The same address with the trailing slash added or removed: some servers only answer one. */
export const toggleSlash = (u: string) => {
  try {
    const url = new URL(u);
    if (url.pathname === "/" || url.search) return null;
    url.pathname = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname + "/";
    return url.toString();
  } catch {
    return null;
  }
};

const sameDocument = (a: string, b: string) => {
  const norm = (u: string) => cleanUrl(u).replace(/^http:/, "https:").replace("://www.", "://").replace(/\/$/, "");
  return norm(a) === norm(b);
};

export interface Probe {
  /** HTTP status after redirects; 0 when the request itself failed. */
  status: number;
  /** Where the request ended up. */
  final: string;
}

export interface Verdict {
  status: number;
  dead: boolean;
  /** A new address worth storing, when the link has moved. */
  moved: string | null;
}

export const judge = (url: string, p: Probe): Verdict => {
  if (GONE.has(p.status)) return { status: p.status, dead: true, moved: null };
  if (p.status < 200 || p.status >= 400) return { status: p.status, dead: false, moved: null }; // blocked, rate-limited or down: not proof of anything
  let from: URL, to: URL;
  try {
    from = new URL(url);
    to = new URL(p.final || url);
  } catch {
    return { status: p.status, dead: false, moved: null };
  }
  const deep = from.pathname.replace(/\/$/, "").length > 0;
  const home = to.pathname === "/" || to.pathname === "";
  if (deep && home && !to.search) return { status: p.status, dead: true, moved: null };
  if (sameDocument(url, p.final) || AUTH_WALL.test(to.pathname + to.search)) return { status: p.status, dead: false, moved: null };
  return { status: p.status, dead: false, moved: cleanUrl(p.final) };
};

export const probe = (url: string): Effect.Effect<Probe> =>
  Effect.promise(async () => {
    try {
      const res = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
        signal: AbortSignal.timeout(10_000),
      });
      void res.body?.cancel().catch(() => {});
      return { status: res.status, final: res.url || url };
    } catch {
      return { status: 0, final: url };
    }
  });

/** Probe a link; if it looks gone, try the other trailing-slash form before calling it dead. */
export const checkLink = (url: string) =>
  Effect.gen(function* () {
    const first = judge(url, yield* probe(url));
    if (!first.dead) return first;
    const alt = toggleSlash(url);
    if (!alt) return first;
    const second = judge(alt, yield* probe(alt));
    return second.dead || second.status < 200 || second.status >= 400 ? first : { ...second, moved: second.moved ?? alt };
  });

import * as Effect from "effect/Effect";
import { arxivId } from "./sources.ts";

/**
 * Pictures for the line. Three kinds, each with its own rules:
 *
 * - `figure`: the first real figure of an arXiv paper, from its HTML rendering.
 *   Only for papers whose license allows reuse (CC BY / BY-SA / BY-NC /
 *   BY-NC-SA / CC0), always shown with its caption and credit.
 * - `og`:     the preview image a publisher declares for its own page
 *   (og:image), used the way link previews use it: small, credited, linking back.
 * - `mark`:   the owner's GitHub avatar for releases, shown as a source mark.
 *
 * Parsers are pure and tested; `enrichOne` does the fetching.
 */
export type ImageKind = "figure" | "og" | "mark";

export interface Picture {
  url: string;
  kind: ImageKind;
  caption: string | null;
  credit: string | null;
}

// ── html helpers ──────────────────────────────────────────────────────────
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTITIES[e.toLowerCase()] ?? m),
  );

/** Attributes of one start tag, lower-cased names, decoded values. */
export const attrs = (tag: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const re = /([^\s=<>"'/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  for (let m; (m = re.exec(tag)); ) out[m[1]!.toLowerCase()] = decodeEntities((m[2] ?? m[3] ?? m[4] ?? "").trim());
  return out;
};

const resolve = (href: string, base: string) => {
  try {
    const u = new URL(href, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
};

const isVector = (u: string) => /\.svgz?(\?|#|$)/i.test(u);

// ── og:image ──────────────────────────────────────────────────────────────
/** The page's declared preview image, or null when it is missing, tiny or a vector. */
export const parseOgImage = (html: string, pageUrl: string): string | null => {
  const end = html.search(/<\/head\s*>/i);
  const head = end >= 0 ? html.slice(0, end) : html;
  const metas = head.match(/<meta\b[^>]*>/gi) ?? [];
  const props: Record<string, string> = {};
  for (const m of metas) {
    const a = attrs(m);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if (key && a.content && !(key in props)) props[key] = a.content;
  }
  const raw = props["og:image:secure_url"] || props["og:image"] || props["og:image:url"] || props["twitter:image"] || props["twitter:image:src"];
  if (!raw) return null;
  const w = Number(props["og:image:width"]);
  const h = Number(props["og:image:height"]);
  if ((w && w < 300) || (h && h < 150)) return null;
  const url = resolve(raw, pageUrl);
  return url && !isVector(url) ? url : null;
};

// ── arXiv ─────────────────────────────────────────────────────────────────
/** Licenses that allow showing a figure with attribution. Everything else (incl. arXiv's default) is no. */
export const licenseLabel = (url: string | null): string | null => {
  if (!url) return null;
  const m = /creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/([\d.]+)/i.exec(url);
  if (!m) return null;
  const [, family, code, version] = m as unknown as [string, string, string, string];
  if (family.toLowerCase() === "publicdomain") return code.toLowerCase() === "zero" ? "CC0" : null;
  const c = code.toLowerCase();
  if (!["by", "by-sa", "by-nc", "by-nc-sa"].includes(c)) return null; // no-derivatives licenses stay out
  return `CC ${c.toUpperCase()} ${version}`;
};

/** `<license>` from an OAI-PMH arXiv record; null means arXiv's default (no reuse). */
export const parseOaiLicense = (xml: string): string | null => /<license>\s*([^<\s]+)\s*<\/license>/i.exec(xml)?.[1] ?? null;

/** Authors from an OAI-PMH arXiv record, as "Lastname" / "Lastname and Lastname" / "Lastname et al." */
export const parseOaiCredit = (xml: string): string | null => {
  const names = [...xml.matchAll(/<keyname>\s*([^<]+?)\s*<\/keyname>/gi)].map((m) => decodeEntities(m[1]!));
  if (!names.length) return null;
  return names.length === 1 ? names[0]! : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]} et al.`;
};

const stripTags = (s: string) =>
  decodeEntities(s.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .trim();

/** The `<figure>…</figure>` starting at `start`, nested panels included. */
const figureBlock = (html: string, start: number) => {
  const re = /<(\/?)figure\b/gi;
  re.lastIndex = start;
  let depth = 0;
  for (let m; (m = re.exec(html)); ) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + 9);
    if (m.index - start > 60_000) break;
  }
  return html.slice(start, start + 20_000);
};

/**
 * The first substantial figure of an arXiv HTML (LaTeXML) paper, with its caption.
 * `base` is the directory the figure paths are relative to.
 */
export const parseArxivFigure = (html: string, pageUrl: string): { url: string; caption: string | null } | null => {
  // Resolve exactly as a browser would: against <base href> when present, else the page URL.
  // (arXiv's figure paths carry the version directory: /html/2612.07624 + "2612.07624v1/fig.png".)
  const baseTag = /<base\b[^>]*href\s*=\s*["']([^"']+)["']/i.exec(html)?.[1];
  const dir = baseTag ? resolve(baseTag, pageUrl) : pageUrl;
  if (!dir) return null;
  const figRe = /<figure\b[^>]*class\s*=\s*["'][^"']*\bltx_figure\b[^"']*["'][^>]*>/gi;
  for (let f; (f = figRe.exec(html)); ) {
    const body = figureBlock(html, f.index);
    const imgs = body.match(/<img\b[^>]*>/gi) ?? [];
    const pick = imgs.map(attrs).find((a) => {
      if (!a.src || isVector(a.src)) return false;
      const w = Number(a.width) || 0;
      const h = Number(a.height) || 0;
      return (!w || w >= 240) && (!h || h >= 100);
    });
    if (!pick) continue;
    const url = resolve(pick.src!, dir);
    if (!url) continue;
    const cap = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(body)?.[1];
    const caption = cap ? stripTags(cap).replace(/^(Figure|Fig\.)\s*(\d+)\s*[:.]\s*/i, "Figure $2. ").slice(0, 320) : null;
    return { url, caption: caption || null };
  }
  return null;
};

/**
 * Stop rule for arXiv HTML: read until the first raster figure image (LaTeXML marks them
 * ltx_graphics) and the figure around it has closed. Tables and inline-SVG diagrams often come first.
 */
export const untilFirstRasterFigure = () => {
  let seen = false;
  return (chunk: string) => {
    const at = chunk.search(/ltx_graphics/);
    if (at >= 0) seen = true;
    return seen && chunk.indexOf("</figure>", Math.max(0, at)) >= 0;
  };
};

// ── GitHub ────────────────────────────────────────────────────────────────
export const githubOwner = (url: string) => /^https:\/\/github\.com\/([^/]+)\//i.exec(url)?.[1] ?? null;
export const ownerMark = (owner: string) => `https://github.com/${encodeURIComponent(owner)}.png?size=96`;

/** Sites whose pages don't carry a useful preview for a stranger (or need JS to produce one). */
const SKIP_HOSTS = /(^|\.)(x\.com|twitter\.com|news\.ycombinator\.com|reddit\.com|linkedin\.com|facebook\.com|instagram\.com)$/i;
export const skipPreview = (url: string) => {
  try {
    const u = new URL(url);
    return SKIP_HOSTS.test(u.hostname) || /\.pdf($|\?)/i.test(u.pathname);
  } catch {
    return true;
  }
};

// ── fetching ──────────────────────────────────────────────────────────────
const UA = "swfactory.org-preview/1.0 (+https://swfactory.org/about)";

/**
 * Read a response as text until `stop` says so or `max` bytes, then cancel the rest. Saves CPU and bandwidth.
 * `stop` sees each new chunk (with a little overlap), never the whole text again.
 */
export const readUntil = async (res: Response, stop: RegExp | ((chunk: string) => boolean), max: number) => {
  // Regexes see a small seam from the previous chunk so a marker split across chunks still matches;
  // counting predicates see each chunk exactly once.
  const test = typeof stop === "function" ? (_seam: string, piece: string) => stop(piece) : (seam: string, piece: string) => stop.test(seam + piece);
  if (!res.body) return "";
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let out = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      const piece = dec.decode(value, { stream: true });
      const seam = out.slice(-16);
      out += piece;
      if (test(seam, piece) || bytes >= max) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return out;
};

const get = (url: string, accept: string, ms = 9000) =>
  fetch(url, { headers: { "user-agent": UA, accept }, redirect: "follow", signal: AbortSignal.timeout(ms) });

/** Null when the URL answers with an image we can transform; otherwise why not (status, type). */
export const imageProblem = async (url: string): Promise<string | null> => {
  try {
    const res = await get(url, "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", 7000);
    const type = res.headers.get("content-type") ?? "";
    const len = Number(res.headers.get("content-length") ?? 0);
    res.body?.cancel().catch(() => {});
    if (res.ok && /^image\/(png|jpe?g|webp|gif|avif)/i.test(type) && len < 20_000_000) return null;
    return `${res.status} ${type || "no type"} ${len || "?"}B`;
  } catch (e) {
    return e instanceof Error ? e.name : "error";
  }
};

/** What an HTML page looked like when no figure was found: enough to fix the parser. */
const figureCensus = (html: string) => {
  const title = /<title>([^<]{0,80})/i.exec(html)?.[1]?.trim() ?? "";
  const count = (re: RegExp) => html.match(re)?.length ?? 0;
  const firstFig = /<figure\b[^>]{0,120}/i.exec(html)?.[0] ?? "";
  const firstImg = /<img\b[^>]{0,160}/i.exec(html)?.[0] ?? "";
  return `len=${html.length} figure=${count(/<figure\b/gi)} ltx_figure=${count(/ltx_figure\b/gi)} img=${count(/<img\b/gi)} title="${title}" first=${firstFig} img0=${firstImg}`.slice(0, 480);
};

/** Why an item has no picture; stored so coverage can be inspected (`/status`, D1). */
export interface NoPicture {
  none: string;
}
const no = (none: string): NoPicture => ({ none });

export interface Target {
  id: string;
  kind: string;
  url: string;
}

/**
 * Find the picture for one item. Resolves to:
 *   a Picture → store it;  { none } → definitively none, with the reason;  "retry" → transient failure.
 */
export const findPicture = (t: Target): Effect.Effect<Picture | NoPicture | "retry"> =>
  Effect.promise(async (): Promise<Picture | NoPicture | "retry"> => {
    try {
      if (t.kind === "release") {
        const owner = githubOwner(t.url);
        return owner ? { url: ownerMark(owner), kind: "mark", caption: null, credit: null } : no("no-owner");
      }
      if (t.kind === "paper") {
        const id = arxivId(t.url);
        if (!id) return no("no-id");
        const oai = await get(`https://export.arxiv.org/oai2?verb=GetRecord&identifier=oai:arXiv.org:${id}&metadataPrefix=arXiv`, "application/xml");
        if (!oai.ok) return oai.status >= 500 || oai.status === 429 ? "retry" : no(`oai-${oai.status}`);
        const rec = await oai.text();
        const license = licenseLabel(parseOaiLicense(rec));
        if (!license) return no("license");
        const page = await get(`https://arxiv.org/html/${id}`, "text/html");
        if (!page.ok) return page.status >= 500 || page.status === 429 ? "retry" : no(`html-${page.status}`);
        const html = await readUntil(page, untilFirstRasterFigure(), 2_000_000);
        const fig = parseArxivFigure(html, page.url || `https://arxiv.org/html/${id}`);
        if (!fig) return no(`no-figure ${page.url} ${figureCensus(html)}`);
        const bad = await imageProblem(fig.url);
        if (bad) return no(`figure-unreachable ${fig.url} ${bad}`);
        const who = parseOaiCredit(rec);
        return { url: fig.url, kind: "figure", caption: fig.caption, credit: `${who ? `${who}, ` : ""}${license}` };
      }
      if (skipPreview(t.url)) return no("skipped-host");
      const page = await get(t.url, "text/html,application/xhtml+xml");
      if (!page.ok) return page.status >= 500 || page.status === 429 ? "retry" : no(`page-${page.status}`);
      if (!/html/i.test(page.headers.get("content-type") ?? "")) {
        page.body?.cancel().catch(() => {});
        return no("not-html");
      }
      const html = await readUntil(page, /<\/head\s*>/i, 400_000);
      const og = parseOgImage(html, page.url || t.url);
      if (!og) return no("no-preview");
      const bad = await imageProblem(og);
      if (bad) return no(`preview-unreachable ${og} ${bad}`);
      return { url: og, kind: "og", caption: null, credit: null };
    } catch {
      return "retry";
    }
  });

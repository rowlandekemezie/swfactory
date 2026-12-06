/**
 * Tolerant, zero-dependency Atom/RSS extraction. Workers have no DOMParser;
 * feeds are regular enough that targeted regexes are both faster and safer
 * than a general XML parser for our needs.
 */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

const unCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

export const blocks = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "g"))].map((m) => m[0]);

/** Text content of the first `<tag>` in `block`, entity-decoded. */
export const text = (block: string, tag: string): string => {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block);
  return m ? decodeEntities(unCdata(m[1]!)).trim() : "";
};

/** Attribute of the first `<tag ...>` matching an optional attribute predicate. */
export const attr = (block: string, tag: string, name: string, where?: (tagSrc: string) => boolean): string => {
  for (const m of block.matchAll(new RegExp(`<${tag}\\s[^>]*?/?>`, "g"))) {
    if (where && !where(m[0])) continue;
    const a = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(m[0]);
    if (a) return decodeEntities(a[2] ?? a[3] ?? "");
  }
  return "";
};

export const stripHtml = (s: string) =>
  decodeEntities(
    s
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();

export const truncate = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, "") + "…");

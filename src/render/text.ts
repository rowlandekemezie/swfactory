import { glossary } from "../content/glossary.ts";
import { tracks } from "../content/tracks.ts";
import type { Ranked } from "../db/items.ts";
import { esc } from "../lib/html.ts";
import { stripMarkdown } from "../lib/md.ts";
import { ago, itemHref, rawLesson } from "./pages.ts";
import { SITE } from "./layout.ts";

// ── terminal (curl swfactory.xyz) ────────────────────────────────────────
const A = { r: "\x1b[0m", b: "\x1b[1m", d: "\x1b[2m", y: "\x1b[33m", c: "\x1b[36m", g: "\x1b[32m", m: "\x1b[35m" };
const GLYPH: Record<string, string> = { paper: "∂", release: "⇡", discussion: "¶", post: "§" };

export const terminalHome = (items: Ranked[]) => {
  const lines = [
    "",
    `${A.y}${A.b}  ▚ swfactory${A.r}${A.d} — the software factory, shipped daily${A.r}`,
    `${A.d}  ${"─".repeat(64)}${A.r}`,
    "",
    ...items.slice(0, 25).flatMap((i, n) => [
      `${A.d}${String(n + 1).padStart(3)}.${A.r} ${A.y}${String(i.score).padStart(2)}${A.r} ${A.c}${GLYPH[i.kind]}${A.r} ${A.b}${i.title}${A.r}`,
      `        ${A.d}${i.source} · ${ago(i.publishedAt)} ago · ${i.tags.map((t) => "#" + t).join(" ")}${A.r}`,
      `        ${A.d}${i.url}${A.r}`,
    ]),
    "",
    `${A.g}  learn${A.r}   curl ${SITE.domain}/learn`,
    `${A.g}  json${A.r}    curl ${SITE.domain}/api/items.json`,
    `${A.g}  agents${A.r}  curl ${SITE.domain}/llms.txt`,
    "",
  ];
  return lines.join("\n");
};

export const terminalLearn = () =>
  [
    "",
    `${A.y}${A.b}  ▚ swfactory/learn${A.r}`,
    "",
    ...tracks.flatMap((t) => [
      `  ${A.b}${t.title}${A.r} ${A.d}— ${t.tagline}${A.r}`,
      ...t.lessons.map((l, i) => `   ${A.d}${String(i + 1).padStart(2, "0")}${A.r} ${l.title} ${A.d}(${l.minutes}m)  curl ${SITE.domain}/learn/${t.slug}/${l.slug}.md${A.r}`),
      "",
    ]),
  ].join("\n");

// ── Atom ─────────────────────────────────────────────────────────────────
export const atom = (items: Ranked[]) => {
  const updated = new Date(Math.max(Date.now() - 6e4, ...items.map((i) => i.ingestedAt))).toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>swfactory — the software factory, daily</title>
  <subtitle>${esc(SITE.tagline)}</subtitle>
  <link href="${SITE.origin}/feed.xml" rel="self"/>
  <link href="${SITE.origin}/"/>
  <id>${SITE.origin}/</id>
  <updated>${updated}</updated>
${items
  .slice(0, 50)
  .map(
    (i) => `  <entry>
    <title>${esc(i.title)}</title>
    <link href="${esc(i.url)}"/>
    <id>${SITE.origin}${esc(itemHref(i.id))}</id>
    <updated>${new Date(i.publishedAt).toISOString()}</updated>
    ${i.author ? `<author><name>${esc(i.author)}</name></author>` : `<author><name>${esc(i.source)}</name></author>`}
    ${i.tags.map((t) => `<category term="${esc(t)}"/>`).join("")}
    <summary>${esc(i.summary)}</summary>
  </entry>`,
  )
  .join("\n")}
</feed>`;
};

// ── llms.txt ─────────────────────────────────────────────────────────────
export const llmsTxt = () => `# swfactory

> ${SITE.tagline} News is ingested from arXiv, Hacker News, GitHub releases and engineering blogs; lessons are original.

## Learn
${tracks.flatMap((t) => t.lessons.map((l) => `- [${t.title}: ${l.title}](${SITE.origin}/learn/${t.slug}/${l.slug}.md): ${l.summary}`)).join("\n")}

## Reference
- [Glossary](${SITE.origin}/api/glossary.json): ${glossary.length} terms, JSON
- [Items API](${SITE.origin}/api/items.json): ranked news items, JSON; supports kind, tag, sort, limit
- [Search API](${SITE.origin}/api/search.json?q=harness): full-text search
- [Atom feed](${SITE.origin}/feed.xml)

## Optional
- [Everything in one file](${SITE.origin}/llms-full.txt)
`;

export const llmsFull = () =>
  tracks.flatMap((t) => t.lessons.map((l) => rawLesson(t, l))).join("\n\n---\n\n") +
  "\n\n---\n\n# Glossary\n\n" +
  glossary.map((g) => `## ${g.term}\n\n${g.short}\n\n${stripMarkdown(g.long)}`).join("\n\n");

export const sitemap = (ids: string[]) => {
  const urls = [
    "/", "/reels", "/learn", "/lab", "/lab/harness", "/lab/factory", "/glossary", "/about",
    ...tracks.flatMap((t) => t.lessons.map((l) => `/learn/${t.slug}/${l.slug}`)),
    ...ids.map(itemHref),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE.origin}${esc(u)}</loc></url>`).join("\n")}\n</urlset>`;
};

export const robots = () => `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${SITE.origin}/sitemap.xml\n`;

export const manifest = () =>
  JSON.stringify({
    name: "swfactory",
    short_name: "swfactory",
    description: SITE.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#0a0c0e",
    theme_color: "#0a0c0e",
    icons: [{ src: "/og.svg", sizes: "any", type: "image/svg+xml" }],
  });

export const ogSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#0a0c0e"/>
<g stroke="#1b2127">${Array.from({ length: 25 }, (_, i) => `<path d="M${i * 50} 0V630"/>`).join("")}${Array.from({ length: 13 }, (_, i) => `<path d="M0 ${i * 50}H1200"/>`).join("")}</g>
<path d="M110 400h90v-120l90 60v-60l90 60V220h90v180" fill="none" stroke="#ffb020" stroke-width="22" stroke-linejoin="round" stroke-linecap="round"/>
<text x="110" y="500" font-family="ui-monospace,Menlo,monospace" font-size="64" font-weight="700" fill="#e8eaed">sw<tspan fill="#ffb020">factory</tspan></text>
<text x="110" y="555" font-family="ui-sans-serif,system-ui,sans-serif" font-size="30" fill="#aab3bd">The software factory, shipped daily. Harness engineering news + lessons.</text>
</svg>`;

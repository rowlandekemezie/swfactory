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

> ${SITE.tagline} News is ingested from arXiv, Hacker News, Lobsters, Bluesky profiles, GitHub releases and engineering blogs; lessons are original.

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
    "/", "/learn", "/lab", "/lab/harness", "/lab/factory", "/glossary", "/about",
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
    background_color: "#fdfdfc",
    theme_color: "#fdfdfc",
    icons: [{ src: "/og.svg", sizes: "any", type: "image/svg+xml" }],
  });

export const ogSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#fdfdfc"/>
<g transform="translate(96 92)"><rect x=".75" y=".75" width="46.5" height="46.5" rx="11" fill="#121211"/><path d="M11 35h8v-8h8v-8h11" fill="none" stroke="#fdfdfc" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>
<text x="162" y="127" font-family="-apple-system,'Segoe UI',system-ui,sans-serif" font-size="30" font-weight="650" letter-spacing="-0.6" fill="#121211">swfactory</text>
<text x="96" y="352" font-family="Newsreader,Georgia,'Times New Roman',serif" font-size="104" font-weight="500" letter-spacing="-3" fill="#121211">The software factory,</text>
<text x="96" y="462" font-family="Newsreader,Georgia,'Times New Roman',serif" font-size="104" font-weight="500" letter-spacing="-3" fill="#121211">shipped daily.</text>
<path d="M96 530H1104" stroke="#ebebe8" stroke-width="2"/>
<text x="96" y="575" font-family="-apple-system,'Segoe UI',system-ui,sans-serif" font-size="26" fill="#82827c">Harness engineering news, papers and hands-on lessons</text>
</svg>`;

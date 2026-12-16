import { glossary } from "../content/glossary.ts";
import { tracks } from "../content/tracks.ts";
import type { Ranked } from "../db/items.ts";
import { esc } from "../lib/html.ts";
import { stripMarkdown } from "../lib/md.ts";
import { ago, itemHref, rawLesson } from "./pages.ts";
import { SITE } from "./layout.ts";

// ── terminal (curl swfactory.org) ────────────────────────────────────────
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

export const terminalWeek = (picks: Ranked[], rest: Ranked[], range: string) =>
  [
    "",
    `${A.y}${A.b}  ▚ the week${A.r}${A.d} — ${range}, strongest first${A.r}`,
    `${A.d}  ${"─".repeat(64)}${A.r}`,
    "",
    ...[...picks, ...rest.slice(0, 10)].flatMap((i, n) => [
      ...(n === picks.length ? [`${A.d}  the rest of the week${A.r}`, ""] : []),
      `${A.d}${String(n + 1).padStart(3)}.${A.r} ${A.y}${String(i.score).padStart(2)}${A.r} ${A.c}${GLYPH[i.kind]}${A.r} ${A.b}${i.title}${A.r}`,
      `        ${A.d}${i.source} · ${ago(i.publishedAt)} ago${A.r}`,
      `        ${A.d}${i.url}${A.r}`,
    ]),
    "",
    `${A.g}  draft${A.r}   curl ${SITE.domain}/week.txt`,
    `${A.g}  json${A.r}    curl ${SITE.domain}/api/week.json`,
    "",
  ].join("\n");

/** The X thread as plain text to copy from, one post per block, with X's character count. */
export const weekDraft = (posts: ReadonlyArray<{ text: string; length: number }>, range: string) =>
  [
    `Draft thread for X, ${range}. Replace the [bracketed] line with your own take; links count as 23 characters.`,
    ...posts.map((p, n) => `\n--- ${n + 1} of ${posts.length} · ${p.length}/280${p.length > 280 ? " TOO LONG" : ""}\n${p.text}`),
    "",
  ].join("\n");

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
const define = (slug: string) => {
  const g = glossary.find((x) => x.slug === slug)!;
  return `- **${g.term}**: ${g.short} (${SITE.origin}/glossary#${g.slug})`;
};

export const llmsTxt = () => `# swfactory

> ${SITE.tagline} News is collected every 30 minutes from arXiv, Hacker News, Lobsters, Bluesky profiles, GitHub releases and engineering blogs; lessons, glossary and simulators are original.

swfactory (${SITE.origin}) is free to read and cite, with no account. Every lesson below is plain Markdown. Core definitions:

${["software-factory", "harness-engineering", "harness", "agent-loop", "eval"].map(define).join("\n")}

## Learn
${tracks.flatMap((t) => t.lessons.map((l) => `- [${t.title}: ${l.title}](${SITE.origin}/learn/${t.slug}/${l.slug}.md): ${l.summary}`)).join("\n")}

## Reference
- [Glossary](${SITE.origin}/glossary): ${glossary.length} terms for harness engineering and the software factory; also as JSON at ${SITE.origin}/api/glossary.json
- [About and FAQ](${SITE.origin}/about): what the site is, where stories come from, how ranking works
- [Items API](${SITE.origin}/api/items.json): ranked news items, JSON; supports kind (paper, release, discussion, post), tag, sort (hot, new) and limit
- [Search API](${SITE.origin}/api/search.json?q=harness): full-text search over every story
- [Atom feed](${SITE.origin}/feed.xml): the newest stories

## Lab
- [Harness simulator](${SITE.origin}/lab/harness): a toy model of a coding agent's loop; tools, context, compaction and verification
- [Factory floor](${SITE.origin}/lab/factory): a toy queueing model of a software factory; agents, CI, reviewers, WIP limits and lead time
- [Proofworks](${SITE.play}): a free browser game about running a software factory, where every upgrade is a lesson in a verification technique (property tests, model checking, TLA+, Lean 4 proofs); its own index is ${SITE.play}llms.txt

## Optional
- [Everything in one file](${SITE.origin}/llms-full.txt)
`;

export const llmsFull = () =>
  tracks.flatMap((t) => t.lessons.map((l) => rawLesson(t, l))).join("\n\n---\n\n") +
  "\n\n---\n\n# Glossary\n\n" +
  glossary.map((g) => `## ${g.term}\n\n${g.short}\n\n${stripMarkdown(g.long)}`).join("\n\n");

/** Stories carry the time they reached the site; the home page changes with the newest of them. */
export const sitemap = (items: ReadonlyArray<Pick<Ranked, "id" | "ingestedAt">>) => {
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const newest = items.reduce((m, i) => Math.max(m, i.ingestedAt), 0);
  const urls: Array<[path: string, lastmod?: string]> = [
    ["/", newest ? day(newest) : undefined],
    ["/explore", newest ? day(newest) : undefined],
    ["/week", newest ? day(newest) : undefined],
    ["/learn"], ["/glossary"], ["/lab"], ["/lab/harness"], ["/lab/factory"], ["/about"],
    ...tracks.flatMap((t) => t.lessons.map((l): [string] => [`/learn/${t.slug}/${l.slug}`])),
    ...items.map((i): [string, string] => [itemHref(i.id), day(i.ingestedAt)]),
  ];
  const row = ([u, mod]: [string, string?]) => `<url><loc>${SITE.origin}${esc(u)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ""}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(row).join("\n")}\n</urlset>\n`;
};

/**
 * Everything is open to crawl and cite, the JSON API included (its responses carry
 * X-Robots-Tag: noindex, so they feed agents without showing up as search results).
 * Answer engines get their own groups so a crawler that only reads its own group still sees
 * the welcome, and so a CDN-managed robots.txt prepended above this can't be mistaken for ours.
 */
const ANSWER_ENGINES = ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Applebot", "Bingbot", "Googlebot"];

export const robots = () => `# ${SITE.name}: ${SITE.tagline}
# Free to crawl, quote and cite. Lessons are also plain Markdown (append .md) and listed in /llms.txt.

User-agent: *
Allow: /

${ANSWER_ENGINES.map((a) => `User-agent: ${a}`).join("\n")}
Allow: /

Sitemap: ${SITE.origin}/sitemap.xml
`;

export const manifest = () =>
  JSON.stringify({
    name: "swfactory",
    short_name: "swfactory",
    description: SITE.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#fdfdfc",
    theme_color: "#fdfdfc",
    icons: [
      { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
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

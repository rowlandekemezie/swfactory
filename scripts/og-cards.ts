// Not type-checked with the Worker: it runs under Bun with the globally installed Playwright.
/**
 * Renders the share cards (1200×630 PNG) for the site's own pages into public/og/.
 * Social networks don't render SVG previews, so these are rasterized once and committed.
 *
 *   bun scripts/og-cards.ts        # needs Playwright's Chromium (preinstalled in CI images)
 *
 * Re-run when lessons change. News items use their own picture, or default.png.
 */
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { glossary } from "../src/content/glossary.ts";
import { tracks } from "../src/content/tracks.ts";
import { MARK } from "../src/lib/icons.ts";

interface Card {
  file: string;
  eyebrow: string;
  title: string;
  foot: string;
}

const lessons = tracks.flatMap((t) => t.lessons.map((l) => ({ t, l })));
const total = lessons.length;
const cards: Card[] = [
  { file: "default", eyebrow: "News and lessons", title: "The software factory, shipped daily.", foot: "Papers · releases · threads · lessons" },
  { file: "learn", eyebrow: "Learn", title: `${tracks.length} tracks on building with coding agents.`, foot: `${total} lessons · ${tracks.map((t) => t.title).join(" · ")}` },
  { file: "lab", eyebrow: "The lab", title: "Toy models you can take apart.", foot: "Harness simulator · Factory floor" },
  { file: "lab-harness", eyebrow: "The lab", title: "Harness simulator", foot: "A toy model · tools, context, compaction and verification" },
  { file: "lab-factory", eyebrow: "The lab", title: "Factory floor", foot: "A toy model · agents, reviewers, WIP limits and lead time" },
  { file: "glossary", eyebrow: "Glossary", title: `${glossary.length} terms for the software factory.`, foot: "From agent loop to WIP limit" },
  { file: "about", eyebrow: "About", title: "How swfactory is built.", foot: "Open API · ranking · sources" },
  ...lessons.map(({ t, l }, n) => ({
    file: `${t.slug}-${l.slug}`,
    eyebrow: `${t.title} · Lesson ${t.lessons.indexOf(l) + 1} of ${t.lessons.length}`,
    title: l.title,
    foot: `${l.minutes} min read · ${n + 1} of ${total} in Learn`,
  })),
];

const font = (await readFile("public/fonts/newsreader-v1.woff2")).toString("base64");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const page = (c: Card) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Newsreader; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 400 600; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; }
body { --bg: #fdfdfc; background: #fdfdfc; color: #121211; font-family: Inter, "Helvetica Neue", Arial, sans-serif; padding: 64px 80px 56px; display: flex; flex-direction: column; -webkit-font-smoothing: antialiased; }
.top { display: flex; align-items: center; gap: 12px; font-weight: 600; font-size: 26px; letter-spacing: -0.01em; }
.top svg { width: 30px; height: 30px; }
.eyebrow { margin-top: auto; color: #82827c; font-size: 26px; letter-spacing: -0.005em; }
h1 { margin-top: 18px; font: 500 ${c.title.length > 48 ? 68 : 80}px/1.04 Newsreader, Georgia, serif; letter-spacing: -0.022em; max-width: 980px; text-wrap: balance; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.foot { margin-top: 44px; padding-top: 22px; border-top: 1.5px solid #ebebe8; display: flex; justify-content: space-between; color: #4b4b47; font-size: 22px; }
.foot b { color: #121211; font-weight: 600; }
</style></head><body>
<div class="top">${MARK.replace("<svg", '<svg color="#121211"')}<span>swfactory</span></div>
<div class="eyebrow">${esc(c.eyebrow)}</div>
<h1>${esc(c.title)}</h1>
<div class="foot"><span>${esc(c.foot)}</span><b>swfactory.org</b></div>
</body></html>`;

await mkdir("public/og", { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const c of cards) {
  await tab.setContent(page(c), { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: `public/og/${c.file}.png`, type: "png" });
}
await browser.close();
console.log(`${cards.length} cards → public/og/`);

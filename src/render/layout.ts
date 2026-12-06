import { CSS, JS_ENTRY } from "../generated/assets.ts";
import { html, raw, type Raw } from "../lib/html.ts";

export const SITE = {
  name: "swfactory",
  domain: "swfactory.xyz",
  origin: "https://swfactory.xyz",
  tagline: "The software factory, daily — news, papers and hands-on lessons on harness engineering.",
};

const NAV = [
  ["/", "Feed", "▤"],
  ["/reels", "Reels", "▮"],
  ["/learn", "Learn", "◈"],
  ["/lab", "Lab", "⚙"],
  ["/glossary", "Glossary", "≡"],
] as const;

export const LOGO = raw(
  `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><rect x="1" y="1" width="20" height="20" rx="5" fill="none" stroke="currentColor" stroke-opacity=".35"/><path d="M5 15h3v-4l3 2v-2l3 2V7h3v8" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`,
);

const FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 22"><rect width="22" height="22" rx="5" fill="#0a0c0e"/><path d="M5 15h3v-4l3 2v-2l3 2V7h3v8" fill="none" stroke="#ffb020" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`,
  );

export interface PageOpts {
  title: string;
  description?: string;
  path: string;
  body: Raw;
  bodyClass?: string;
  htmlClass?: string;
  ticker?: Raw;
  jsonLd?: object;
  alternates?: Array<{ type: string; href: string; title: string }>;
  noindex?: boolean;
}

const SPECULATION = JSON.stringify({
  prerender: [{ where: { and: [{ href_matches: "/*" }, { not: { href_matches: ["/api/*", "/*.xml", "/*.txt", "/*.md", "/*.json"] } }] }, eagerness: "moderate" }],
});

/** Inline, render-blocking-free theme boot: avoids a flash of wrong theme. */
const THEME_BOOT = `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export const page = (o: PageOpts): string => {
  const title = o.title === SITE.name ? `${SITE.name} — the software factory, daily` : `${o.title} · ${SITE.name}`;
  const desc = o.description ?? SITE.tagline;
  const url = SITE.origin + o.path;
  const current = (href: string) => (href === "/" ? o.path === "/" : o.path.startsWith(href));
  return (
    "<!doctype html>" +
    html`<html lang="en" class="${o.htmlClass ?? ""}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0a0c0e" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f5f3ee" media="(prefers-color-scheme: light)">
<meta property="og:type" content="website"><meta property="og:site_name" content="${SITE.name}">
<meta property="og:title" content="${o.title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE.origin}/og.svg"><meta name="twitter:card" content="summary_large_image">
${o.noindex ? raw('<meta name="robots" content="noindex">') : ""}
<link rel="icon" href="${FAVICON}">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/atom+xml" title="swfactory feed" href="/feed.xml">
<link rel="alternate" type="application/json" title="swfactory JSON API" href="/api/items.json">
${(o.alternates ?? []).map((a) => html`<link rel="alternate" type="${a.type}" title="${a.title}" href="${a.href}">`)}
<link rel="modulepreload" href="${JS_ENTRY}">
<script>${raw(THEME_BOOT)}</script>
<style>${raw(CSS)}</style>
<script type="speculationrules">${raw(SPECULATION)}</script>
${o.jsonLd ? raw(`<script type="application/ld+json">${JSON.stringify(o.jsonLd).replace(/</g, "\\u003c")}</script>`) : ""}
</head>
<body class="${o.bodyClass ?? ""}">
<a class="sr" href="#main">Skip to content</a>
<header class="top"><div class="wrap">
  <a class="logo" href="/" aria-label="swfactory home">${LOGO}<span>sw<b>factory</b></span></a>
  <nav class="nav" aria-label="Primary">${NAV.map(([h, l]) => html`<a href="${h}"${raw(current(h) ? ' aria-current="page"' : "")}>${l}</a>`)}</nav>
  <span class="sp"></span>
  <button class="cmdk" type="button" data-palette aria-label="Search and commands"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m11 11 3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span>Search, jump, run…</span><kbd>⌘K</kbd></button>
  <button class="icon-btn" type="button" data-theme-toggle aria-label="Toggle theme" title="Toggle theme (t)"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a6.5 6.5 0 1 0 0 13z" fill="currentColor"/><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></button>
</div></header>
${o.ticker ?? ""}
<main id="main">${o.body}</main>
${o.bodyClass?.includes("reels") ? "" : footer()}
<nav class="mnav" aria-label="Mobile">${NAV.map(([h, l, g]) => html`<a href="${h}"${raw(current(h) ? ' aria-current="page"' : "")}><b>${g}</b>${l}</a>`)}</nav>
<div class="hovercard" role="tooltip" hidden></div>
<div class="toast" role="status" aria-live="polite"></div>
<script type="module" src="${JS_ENTRY}"></script>
</body></html>`.value
  );
};

const footer = () => html`<footer class="site"><div class="wrap">
  <div>
    <a href="/about">About</a><a href="/about#api">API</a><a href="/feed.xml">Atom</a><a href="/llms.txt">llms.txt</a><a href="/status">Status</a><a href="/saved">Saved</a>
  </div>
  <div>Built on Cloudflare Workers + D1 · Effect · Alchemy · press <kbd>?</kbd> for shortcuts · <code>curl swfactory.xyz</code></div>
</div></footer>`;

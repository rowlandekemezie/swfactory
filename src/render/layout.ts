import { analyticsOn, POSTHOG } from "../analytics.ts";
import { CSS, JS_ENTRY } from "../generated/assets.ts";
import { html, raw, type Raw } from "../lib/html.ts";
import { icon, MARK, type IconName } from "../lib/icons.ts";

import { SITE } from "../site.ts";
export { SITE };

const NAV: ReadonlyArray<readonly [string, string, IconName]> = [
  ["/", "Home", "home"],
  ["/explore", "Explore", "compass"],
  ["/learn", "Learn", "book"],
  ["/lab", "Lab", "flask"],
  ["/glossary", "Glossary", "hash"],
  ["/saved", "Saved", "bookmark"],
];
/** Phones get five tabs; the rest stay one tap away in the palette. */
const MOBILE = new Set(["/", "/explore", "/learn", "/lab", "/saved"]);

export const LOGO = raw(MARK);

/** Indexable pages let search and answer engines show large previews and full snippets. */
const ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

export interface PageOpts {
  title: string;
  description?: string;
  path: string;
  body: Raw;
  bodyClass?: string;
  htmlClass?: string;
  /** schema.org JSON-LD, usually a `graph()` from schema.ts. */
  jsonLd?: object;
  /** "article" for a story or lesson; everything else is a website page. */
  ogType?: "website" | "article";
  /** ISO dates for article pages. */
  published?: string;
  modified?: string;
  alternates?: Array<{ type: string; href: string; title: string }>;
  noindex?: boolean;
  /** Share card: a path on this site (or absolute URL). Defaults to the site card. */
  image?: string;
  imageAlt?: string;
  /** Origin the page was served from, so share cards resolve before the domain is attached. */
  origin?: string;
}

const SPECULATION = JSON.stringify({
  prerender: [{ where: { and: [{ href_matches: "/*" }, { not: { href_matches: ["/api/*", "/*.xml", "/*.txt", "/*.md", "/*.json"] } }] }, eagerness: "moderate" }],
});

/** Inline, render-blocking-free theme boot: avoids a flash of wrong theme. */
const THEME_BOOT = `document.documentElement.classList.add("js");try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export const page = (o: PageOpts): string => {
  const title = o.title === SITE.name ? `${SITE.name} — the software factory, daily` : `${o.title} · ${SITE.name}`;
  const desc = o.description ?? SITE.tagline;
  const url = SITE.origin + o.path;
  const img = o.image?.startsWith("http") ? o.image : (o.origin ?? SITE.origin) + (o.image ?? "/og/default.png");
  const sized = !o.image || o.image.startsWith("/og/");
  const current = (href: string) => (href === "/" ? o.path === "/" || o.path.startsWith("/i/") : o.path.startsWith(href));
  return (
    "<!doctype html>" +
    html`<html lang="en" class="${o.htmlClass ?? ""}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0b0b0c" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#fdfdfc" media="(prefers-color-scheme: light)">
<meta name="robots" content="${o.noindex ? "noindex" : ROBOTS}">
<meta property="og:type" content="${o.ogType ?? "website"}"><meta property="og:site_name" content="${SITE.name}"><meta property="og:locale" content="en_US">${o.published ? html`<meta property="article:published_time" content="${o.published}">` : ""}${o.modified ? html`<meta property="article:modified_time" content="${o.modified}">` : ""}
<meta property="og:title" content="${o.title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${img}"><meta property="og:image:alt" content="${o.imageAlt ?? o.title}">${sized ? raw('<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">') : ""}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${o.title}"><meta name="twitter:description" content="${desc}"><meta name="twitter:image" content="${img}">
${analyticsOn() && (o.origin ?? SITE.origin) === SITE.origin ? html`<meta name="ph" content="${POSTHOG.key}" data-ui="https://${POSTHOG.region}.posthog.com">` : ""}
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/atom+xml" title="swfactory feed" href="/feed.xml">
<link rel="alternate" type="application/json" title="swfactory JSON API" href="/api/items.json">
${(o.alternates ?? []).map((a) => html`<link rel="alternate" type="${a.type}" title="${a.title}" href="${a.href}">`)}
<link rel="preload" href="/fonts/newsreader-v1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="modulepreload" href="${JS_ENTRY}">
<script>${raw(THEME_BOOT)}</script>
<style>${raw(CSS)}</style>
<script type="speculationrules">${raw(SPECULATION)}</script>
${o.jsonLd ? raw(`<script type="application/ld+json">${JSON.stringify(o.jsonLd).replace(/</g, "\\u003c")}</script>`) : ""}
</head>
<body class="${o.bodyClass ?? ""}">
<a class="sr" href="#main">Skip to content</a>
<div class="app">
<header class="lnav">
  <a class="logo" href="/" aria-label="swfactory home">${LOGO}<span>swfactory</span></a>
  <nav class="lnav-nav" aria-label="Primary">${NAV.map(([h, l, g]) => html`<a href="${h}"${raw(current(h) ? ' aria-current="page"' : "")} title="${l}">${raw(icon(g, 24))}<span>${l}</span></a>`)}</nav>
  <button class="lnav-cta" type="button" data-palette aria-label="Search and commands">${raw(icon("search", 20))}<span>Search</span><kbd>⌘K</kbd></button>
  <span class="sp"></span>
  <button class="lnav-theme" type="button" data-theme-toggle aria-label="Toggle theme" title="Toggle theme (t)">${raw(icon("theme", 22))}<span>Theme</span></button>
</header>
<header class="mtop">
  <a class="logo" href="/" aria-label="swfactory home">${LOGO}<span>swfactory</span></a>
  <span class="sp"></span>
  <button class="icon-btn" type="button" data-palette aria-label="Search">${raw(icon("search", 19))}</button>
  <button class="icon-btn" type="button" data-theme-toggle aria-label="Toggle theme">${raw(icon("theme", 19))}</button>
</header>
<main id="main">${o.body}${o.bodyClass?.includes("social") ? "" : footer()}</main>
</div>
<nav class="mnav" aria-label="Mobile">${NAV.filter(([h]) => MOBILE.has(h)).map(([h, l, g]) => html`<a href="${h}"${raw(current(h) ? ' aria-current="page"' : "")}>${raw(icon(g, 22))}<span>${l}</span></a>`)}</nav>
<div class="hovercard" role="tooltip" hidden></div>
<div class="toast" role="status" aria-live="polite"></div>
<script type="module" src="${JS_ENTRY}"></script>
</body></html>`.value
  );
};

const footer = () => html`<footer class="site"><div class="wrap">
  <nav aria-label="Site">
    <a href="/week">This week</a><a href="/about">About</a><a href="/about#faq">FAQ</a><a href="/about#api">API</a><a href="/feed.xml">Atom feed</a><a href="/llms.txt">llms.txt</a><a href="/status">Status</a><a href="${SITE.play}">Play Proofworks</a><a href="${SITE.repo}" rel="noopener">Source</a>
  </nav>
  <div class="colophon"><span>Rendered at the edge on Cloudflare, built with Effect and Alchemy.</span><span>Press <kbd>?</kbd> for shortcuts</span></div>
</div></footer>`;

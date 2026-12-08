/**
 * schema.org structured data. Every page carries the site's Organization and WebSite nodes plus
 * the nodes for what is on that page, as one JSON-LD @graph. Search engines use it for rich
 * results; answer engines use it to tell what a page is, who published it and what it defines.
 */
import { faq } from "../content/faq.ts";
import { glossary } from "../content/glossary.ts";
import { tracks, type Lesson, type Track } from "../content/tracks.ts";
import type { Item, Kind } from "../domain/model.ts";
import { SITE } from "../site.ts";

type Node = Record<string, unknown>;

const ORG = `${SITE.origin}/#org`;
const WEB = `${SITE.origin}/#website`;
const abs = (path: string) => (path.startsWith("http") ? path : SITE.origin + path);
const free = { "@type": "Offer", price: 0, priceCurrency: "USD", category: "Free" };

export const organization = (): Node => ({
  "@type": "Organization",
  "@id": ORG,
  name: SITE.name,
  url: `${SITE.origin}/`,
  description: SITE.tagline,
  logo: { "@type": "ImageObject", url: `${SITE.origin}/icon-512.png`, width: 512, height: 512 },
  sameAs: [SITE.repo],
});

export const website = (): Node => ({
  "@type": "WebSite",
  "@id": WEB,
  url: `${SITE.origin}/`,
  name: SITE.name,
  alternateName: SITE.domain,
  description: SITE.tagline,
  inLanguage: "en",
  publisher: { "@id": ORG },
  potentialAction: {
    "@type": "SearchAction",
    target: { "@type": "EntryPoint", urlTemplate: `${SITE.origin}/search?q={q}` },
    "query-input": "required name=q",
  },
});

/** The page node itself. `type` is WebPage or a subtype (CollectionPage, AboutPage, FAQPage…). */
export const webPage = (type: string | string[], path: string, name: string, description: string, extra: Node = {}): Node => ({
  "@type": type,
  "@id": `${abs(path)}#page`,
  url: abs(path),
  name,
  description,
  inLanguage: "en",
  isPartOf: { "@id": WEB },
  publisher: { "@id": ORG },
  ...extra,
});

export const breadcrumbs = (trail: ReadonlyArray<readonly [name: string, path: string]>): Node => ({
  "@type": "BreadcrumbList",
  itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })),
});

/** Wraps page nodes with the site's own, ready for a <script type="application/ld+json">. */
export const graph = (nodes: Node[]) => ({ "@context": "https://schema.org", "@graph": [organization(), website(), ...nodes] });

// ── news items ───────────────────────────────────────────────────────────

const WORK: Record<Kind, string> = { paper: "ScholarlyArticle", release: "SoftwareSourceCode", discussion: "DiscussionForumPosting", post: "BlogPosting" };

const people = (author: string | null, kind: Kind) => {
  if (!author) return undefined;
  const names = kind === "paper" ? author.split(/,\s*|\s+and\s+/).filter(Boolean).slice(0, 12) : [author];
  return names.map((name) => ({ "@type": "Person", name }));
};

const repoOf = (url: string) => /^https:\/\/github\.com\/[^/]+\/[^/]+/.exec(url)?.[0];

/** A story page: our page about someone else's paper, release, thread or post. */
export const itemNodes = (i: Item, path: string, description: string, image?: string): Node[] => {
  const published = new Date(i.publishedAt).toISOString();
  const work: Node = {
    "@type": WORK[i.kind],
    "@id": `${abs(path)}#work`,
    headline: i.title.slice(0, 110),
    name: i.title,
    url: i.url,
    datePublished: published,
    author: people(i.author, i.kind),
    publisher: { "@type": "Organization", name: i.source },
    keywords: i.tags.length ? i.tags.join(", ") : undefined,
    discussionUrl: i.discussUrl && i.discussUrl !== i.url ? i.discussUrl : undefined,
    codeRepository: i.kind === "release" ? repoOf(i.url) : undefined,
    image,
  };
  return [
    webPage("WebPage", path, i.title, description, {
      datePublished: new Date(i.ingestedAt).toISOString(),
      about: { "@id": `${abs(path)}#work` },
      isBasedOn: i.url,
      primaryImageOfPage: image ? { "@type": "ImageObject", url: image } : undefined,
      breadcrumb: breadcrumbs([[SITE.name, "/"], [i.title, path]]),
    }),
    work,
  ];
};

// ── learn ────────────────────────────────────────────────────────────────

const courseId = (t: Track) => `${SITE.origin}/learn#${t.slug}`;
const lessonUrl = (t: Track, l: Lesson) => `${SITE.origin}/learn/${t.slug}/${l.slug}`;

export const course = (t: Track): Node => ({
  "@type": "Course",
  "@id": courseId(t),
  name: t.title,
  description: t.tagline,
  url: `${SITE.origin}/learn#${t.slug}`,
  inLanguage: "en",
  isAccessibleForFree: true,
  provider: { "@id": ORG },
  offers: free,
  hasCourseInstance: {
    "@type": "CourseInstance",
    courseMode: "Online",
    courseWorkload: `PT${t.lessons.reduce((m, l) => m + l.minutes, 0)}M`,
  },
  hasPart: t.lessons.map((l) => ({ "@type": "LearningResource", name: l.title, url: lessonUrl(t, l) })),
});

export const learnNodes = (): Node[] => [
  webPage("CollectionPage", "/learn", "Learn", "Hands-on tracks on harness engineering, evals and building the software factory.", {
    mainEntity: {
      "@type": "ItemList",
      itemListElement: tracks.map((t, i) => ({ "@type": "ListItem", position: i + 1, item: course(t) })),
    },
    breadcrumb: breadcrumbs([[SITE.name, "/"], ["Learn", "/learn"]]),
  }),
];

export const lessonNodes = (t: Track, l: Lesson): Node[] => {
  const url = lessonUrl(t, l);
  return [
    webPage("WebPage", url, l.title, l.summary, {
      mainEntity: { "@id": `${url}#lesson` },
      breadcrumb: breadcrumbs([[SITE.name, "/"], ["Learn", "/learn"], [t.title, `/learn#${t.slug}`], [l.title, url]]),
    }),
    {
      "@type": "LearningResource",
      "@id": `${url}#lesson`,
      name: l.title,
      description: l.summary,
      url,
      inLanguage: "en",
      learningResourceType: "Lesson",
      timeRequired: `PT${l.minutes}M`,
      isAccessibleForFree: true,
      author: { "@id": ORG },
      publisher: { "@id": ORG },
      image: `${SITE.origin}/og/${t.slug}-${l.slug}.png`,
      isPartOf: { "@id": courseId(t) },
      encoding: { "@type": "MediaObject", contentUrl: `${url}.md`, encodingFormat: "text/markdown" },
    },
    { ...course(t), hasPart: undefined },
  ];
};

// ── reference ────────────────────────────────────────────────────────────

export const glossaryNodes = (): Node[] => {
  const set = `${SITE.origin}/glossary#terms`;
  return [
    webPage("WebPage", "/glossary", "Glossary", `${glossary.length} terms for harness engineering and the software factory.`, {
      mainEntity: { "@id": set },
      breadcrumb: breadcrumbs([[SITE.name, "/"], ["Glossary", "/glossary"]]),
    }),
    {
      "@type": "DefinedTermSet",
      "@id": set,
      name: "Software factory and harness engineering glossary",
      url: `${SITE.origin}/glossary`,
      hasDefinedTerm: glossary.map((g) => ({
        "@type": "DefinedTerm",
        "@id": `${SITE.origin}/glossary#${g.slug}`,
        name: g.term,
        description: g.short,
        url: `${SITE.origin}/glossary#${g.slug}`,
        inDefinedTermSet: { "@id": set },
      })),
    },
  ];
};

export const aboutNodes = (): Node[] => [
  webPage(["AboutPage", "FAQPage"], "/about", "About", "How swfactory is built, its open API, and how ranking works.", {
    about: { "@id": ORG },
    mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    breadcrumb: breadcrumbs([[SITE.name, "/"], ["About", "/about"]]),
  }),
];

// ── lab ──────────────────────────────────────────────────────────────────

export const simulator = (path: string, name: string, description: string): Node => ({
  "@type": "WebApplication",
  "@id": `${abs(path)}#app`,
  name,
  description,
  url: abs(path),
  applicationCategory: "EducationalApplication",
  operatingSystem: "Any (runs in the browser)",
  browserRequirements: "Requires JavaScript",
  isAccessibleForFree: true,
  offers: free,
  publisher: { "@id": ORG },
});

/** Proofworks lives on its own subdomain; its page carries the full game markup. */
export const proofworks = (): Node => ({
  "@type": ["VideoGame", "LearningResource"],
  "@id": `${SITE.play}#game`,
  name: "Proofworks",
  url: SITE.play,
  description: "A free browser game about running a software factory. Every upgrade is an interactive lesson in a verification technique: property tests, model checking, TLA+ and Lean 4 proofs.",
  gamePlatform: "Web browser",
  genre: ["Simulation", "Puzzle", "Educational"],
  isAccessibleForFree: true,
  offers: free,
  publisher: { "@id": ORG },
});

export const labNodes = (path: string, name: string, description: string, apps: Node[]): Node[] => [
  webPage(apps.length > 1 ? "CollectionPage" : "WebPage", path, name, description, {
    mainEntity: apps.length === 1 ? { "@id": apps[0]!["@id"] } : { "@type": "ItemList", itemListElement: apps.map((a, i) => ({ "@type": "ListItem", position: i + 1, item: a })) },
    breadcrumb: breadcrumbs(path === "/lab" ? [[SITE.name, "/"], ["Lab", "/lab"]] : [[SITE.name, "/"], ["Lab", "/lab"], [name, path]]),
  }),
  ...(apps.length === 1 ? apps : []),
];

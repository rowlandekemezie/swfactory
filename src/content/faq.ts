/**
 * Questions people (and answer engines) ask about the site. Rendered on /about and published as
 * FAQPage structured data from the same list, so the two never drift apart. Keep answers short,
 * plain and true; definitions match the glossary.
 */
export interface Faq {
  q: string;
  a: string;
}

export const faq: Faq[] = [
  {
    q: "What is swfactory?",
    a: "swfactory is a free news and learning site about the software factory and harness engineering. Every 30 minutes it collects new papers, releases, threads and posts on building software with AI agents, and it teaches the craft through hands-on lessons, a glossary and browser simulators.",
  },
  {
    q: "What is a software factory?",
    a: "A software factory is an organization or pipeline where AI agents produce much of the code, while humans design the system, write specs and review the output.",
  },
  {
    q: "What is harness engineering?",
    a: "Harness engineering is the discipline of designing and iterating on the scaffolding around an LLM agent (its loop, tools, context management, sandbox, checks and logging), measured against evals rather than intuition.",
  },
  {
    q: "Where do the stories come from?",
    a: "Searches on arXiv, Hacker News and Lobsters; the public Bluesky feeds of people who write about agents; GitHub releases of the main agent tools; and over thirty engineering blogs and newsletters. X (Twitter) is not read, because its API is paid and scraping it breaks its terms.",
  },
  {
    q: "How are stories ranked?",
    a: "Latest shows the newest stories first. Top ranks them by a transparent factory score: keyword relevance, times an engagement multiplier from points and comments, times a freshness decay with a 96-hour half-life.",
  },
  {
    q: "Is there an API or a feed?",
    a: "Yes. Every endpoint is a plain GET with no key: /api/items.json for stories, /api/search.json for full-text search, /api/glossary.json, an Atom feed at /feed.xml, /llms.txt for AI agents, and every lesson as Markdown by adding .md to its URL.",
  },
  {
    q: "Is it free, and what does it collect?",
    a: "Reading is free and needs no account. Saved stories stay in your own browser. Anonymous usage analytics run through the site's own domain without cookies, IP addresses are discarded, and nothing is kept after you close the tab.",
  },
];

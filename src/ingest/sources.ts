import type { Kind } from "../domain/model.ts";
import { cleanUrl } from "./links.ts";
import { attr, blocks, stripHtml, text, truncate } from "./xml.ts";

/** A normalized record straight out of a feed, before classification. */
export interface Raw {
  id: string;
  kind: Kind;
  title: string;
  url: string;
  source: string;
  author: string | null;
  summary: string;
  publishedAt: number;
  points: number | null;
  comments: number | null;
  discussUrl: string | null;
  /** Curated sources skip the relevance gate. */
  trusted?: boolean;
}

export interface Source {
  name: string;
  url: string;
  parse: (body: string) => Raw[];
}

export const fnv1a = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};

const ARXIV_ID = /arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})/i;
export const arxivId = (url: string) => ARXIV_ID.exec(url)?.[1] ?? null;

/** For identity only (dedupe keys). Links are stored as the publisher wrote them: some servers 404 without the slash. */
export const canonicalUrl = (u: string) => cleanUrl(u).replace(/\/$/, "");

// ── arXiv ────────────────────────────────────────────────────────────────
const ARXIV_QUERY =
  '(cat:cs.SE OR cat:cs.AI OR cat:cs.CL OR cat:cs.LG) AND (abs:"coding agent" OR abs:"coding agents" OR abs:"software engineering agent" OR abs:"agent harness" OR abs:"SWE-bench" OR abs:"agentic coding" OR abs:"repository-level" OR ti:"software agent")';

export const parseArxiv = (xml: string): Raw[] =>
  blocks(xml, "entry").flatMap((e) => {
    const idUrl = text(e, "id");
    const id = arxivId(idUrl);
    if (!id) return [];
    const authors = blocks(e, "author").map((a) => text(a, "name"));
    return [
      {
        id: `arxiv:${id}`,
        kind: "paper" as const,
        title: text(e, "title").replace(/\s+/g, " "),
        url: `https://arxiv.org/abs/${id}`,
        source: "arXiv",
        author: authors.length > 2 ? `${authors[0]} et al.` : authors.join(", ") || null,
        summary: truncate(text(e, "summary").replace(/\s+/g, " "), 900),
        publishedAt: Date.parse(text(e, "published")) || Date.now(),
        points: null,
        comments: null,
        discussUrl: null,
      },
    ];
  });

export const arxiv: Source = {
  name: "arXiv",
  url: `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(ARXIV_QUERY)}&sortBy=submittedDate&sortOrder=descending&max_results=60`,
  parse: parseArxiv,
};

// ── Hacker News (Algolia) ────────────────────────────────────────────────
interface HnHit {
  objectID: string;
  title?: string | null;
  url?: string | null;
  author?: string | null;
  points?: number | null;
  num_comments?: number | null;
  created_at_i?: number;
  story_text?: string | null;
}

export const parseHn = (body: string): Raw[] => {
  const data = JSON.parse(body) as { hits?: HnHit[] };
  return (data.hits ?? []).flatMap((h) => {
    if (!h.title || !h.created_at_i) return [];
    const discuss = `https://news.ycombinator.com/item?id=${h.objectID}`;
    const url = h.url ? cleanUrl(h.url) : discuss;
    const ax = arxivId(url);
    return [
      {
        id: ax ? `arxiv:${ax}` : `hn:${h.objectID}`,
        kind: ax ? ("paper" as const) : ("discussion" as const),
        title: h.title,
        url: ax ? `https://arxiv.org/abs/${ax}` : url,
        source: ax ? "arXiv" : "Hacker News",
        author: h.author ?? null,
        summary: h.story_text ? truncate(stripHtml(h.story_text), 600) : "",
        publishedAt: h.created_at_i * 1000,
        points: h.points ?? 0,
        comments: h.num_comments ?? 0,
        discussUrl: discuss,
      },
    ];
  });
};

const HN_QUERIES = ["coding agent", "agent harness", "claude code", "codex cli", "software factory", "SWE-bench", "MCP server", "agentic coding", "context engineering"];
export const hn: Source[] = HN_QUERIES.map((q) => ({
  name: `HN: ${q}`,
  url: `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(`"${q}"`)}&tags=story&numericFilters=points%3E15&hitsPerPage=25`,
  parse: parseHn,
}));

// ── GitHub releases (Atom) ───────────────────────────────────────────────
const PRERELEASE = /(alpha|beta|nightly|canary|preview|rc\.?\d*|snapshot|dev)\b/i;

export const releaseTitle = (repo: string, tag: string, title: string) => {
  const name = repo.split("/")[1]!;
  const t = title.replace(/^release\s+/i, "").trim() || tag;
  if (t.toLowerCase().startsWith(name.toLowerCase()) || t.startsWith("@")) return t;
  if (t === tag || t.includes(tag) || /^v?\d/.test(t)) return `${name} ${t}`;
  return `${name} ${tag}: ${t}`;
};

const NOISE_PREFIX = /^(chore|ci|build|test|tests|docs|style|refactor)(\([^)]*\))?!?:/i;
const CC_PREFIX = /^(feat|fix|perf|revert)(\([^)]*\))?!?:\s*/i;

/**
 * GitHub release bodies are changelogs: headings, bullet lists, PR links and
 * contributor credits. Keep the substance (the first few meaningful bullets,
 * without "by @user in #123" credits or conventional-commit prefixes) so a
 * release reads like a sentence instead of a log.
 */
export const releaseSummary = (content: string): string => {
  const items = [...content.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
  const bullets = items
    .map((m) => stripHtml(m[1]!).replace(/\s+/g, " ").trim())
    // changesets: "#123 abc1234 Thanks @user! - The actual change"
    .map((t) => t.replace(/^(?:#\d+\s+)?(?:[0-9a-f]{7,40}\s+)?(?:Thanks\s+@[\w.-]+\s*!\s*)?-\s+/i, ""))
    .filter(
      (t) =>
        t &&
        !NOISE_PREFIX.test(t) &&
        !/made their first contribution|^full changelog|^new contributors?|^bump |^updated dependencies|dependabot|renovate/i.test(t) &&
        !/^(@[\w.-]+(\[bot\])?\s+for\s+[#\d,\s]+\.?\s*)+$/i.test(t) && // contributor credits
        !/^[@\w./-]+@\d[\w.-]*$/.test(t), // a bare package@version
    )
    .map((t) =>
      t
        .replace(CC_PREFIX, "")
        .replace(/\s+by\s+@[\w.-]+(\[bot\])?(\s+in\s+\S+)?\s*$/i, "")
        .replace(/\s+in\s+(https?:\/\/\S+|#\d+)\s*$/i, "")
        .replace(/\s*\((#\d+|[0-9a-f]{7,40})\)\s*$/i, "")
        .replace(/[.;:,\s]+$/, "")
        .trim(),
    )
    .filter((t) => t.length > 3);
  if (bullets.length) return truncate(bullets.slice(0, 6).map((t) => t[0]!.toUpperCase() + t.slice(1)).join(". ") + ".", 420);
  // A list made only of credits and dependency bumps has nothing worth summarizing.
  if (items.length) return "";
  return truncate(
    stripHtml(content)
      .replace(/what'?s changed/gi, "")
      .replace(/full changelog:?\s*\S+/gi, "")
      .replace(/\s+/g, " ")
      .trim(),
    420,
  );
};

export const parseGithubReleases = (repo: string) => (xml: string): Raw[] =>
  blocks(xml, "entry")
    .flatMap((e) => {
      const link = attr(e, "link", "href") || text(e, "id");
      let tag = link.split("/").pop() ?? "";
      try {
        tag = decodeURIComponent(tag);
      } catch {}
      const title = text(e, "title") || tag;
      if (PRERELEASE.test(tag) || PRERELEASE.test(title)) return [];
      return [
        {
          id: `gh:${repo}@${tag}`,
          kind: "release" as const,
          title: releaseTitle(repo, tag, title),
          url: link,
          source: repo,
          author: text(blocks(e, "author")[0] ?? "", "name").replace(/^.*(\[bot\]|-bot)$/i, "") || null,
          summary: releaseSummary(text(e, "content")),
          publishedAt: Date.parse(text(e, "updated")) || Date.now(),
          points: null,
          comments: null,
          discussUrl: null,
          trusted: true,
        },
      ];
    })
    .slice(0, 2);

export const RELEASE_REPOS = [
  "anthropics/claude-code",
  "openai/codex",
  "All-Hands-AI/OpenHands",
  "SWE-agent/SWE-agent",
  "Aider-AI/aider",
  "modelcontextprotocol/specification",
  "google-gemini/gemini-cli",
  "sst/opencode",
  "Effect-TS/effect",
  "cloudflare/workers-sdk",
];
export const releases: Source[] = RELEASE_REPOS.map((repo) => ({
  name: `GitHub: ${repo}`,
  url: `https://github.com/${repo}/releases.atom`,
  parse: parseGithubReleases(repo),
}));

// ── Blogs (RSS 2.0 or Atom) ──────────────────────────────────────────────
export const parseFeed = (name: string) => (xml: string): Raw[] => {
  const isAtom = /<feed[\s>]/.test(xml);
  const entries = isAtom ? blocks(xml, "entry") : blocks(xml, "item");
  return entries.slice(0, 30).flatMap((e) => {
    const url = isAtom ? attr(e, "link", "href", (t) => !/rel=["'](?!alternate)/.test(t)) : text(e, "link");
    const title = stripHtml(text(e, "title"));
    if (!url || !title) return [];
    const body = isAtom ? text(e, "summary") || text(e, "content") : text(e, "description") || text(e, "content:encoded");
    const date = isAtom ? text(e, "published") || text(e, "updated") : text(e, "pubDate") || text(e, "dc:date");
    return [
      {
        id: `rss:${fnv1a(canonicalUrl(url))}`,
        kind: "post" as const,
        title,
        url: cleanUrl(url),
        source: name,
        author: (isAtom ? text(blocks(e, "author")[0] ?? "", "name") : text(e, "dc:creator") || text(e, "author")) || null,
        summary: truncate(stripHtml(body), 600),
        publishedAt: Date.parse(date) || Date.now(),
        points: null,
        comments: null,
        discussUrl: null,
      },
    ];
  });
};

/** Every blog passes the relevance gate post by post, so broad feeds only contribute their agent work. */
export const BLOGS: ReadonlyArray<[name: string, url: string]> = [
  ["Simon Willison", "https://simonwillison.net/atom/everything/"],
  ["Latent Space", "https://www.latent.space/feed"],
  ["Lilian Weng", "https://lilianweng.github.io/index.xml"],
  ["Hugging Face", "https://huggingface.co/blog/feed.xml"],
  ["GitHub Blog", "https://github.blog/feed/"],
  ["Cloudflare Blog", "https://blog.cloudflare.com/rss/"],
  ["OpenAI", "https://openai.com/news/rss.xml"],
  ["Martin Fowler", "https://martinfowler.com/feed.atom"],
  ["Mitchell Hashimoto", "https://mitchellh.com/feed.xml"],
  ["Armin Ronacher", "https://lucumr.pocoo.org/feed.atom"],
  ["Hamel Husain", "https://hamel.dev/index.xml"],
  ["Geoffrey Huntley", "https://ghuntley.com/rss/"],
  ["Kent Beck", "https://tidyfirst.substack.com/feed"],
  ["Addy Osmani", "https://addyo.substack.com/feed"],
];
export const blogs: Source[] = BLOGS.map(([name, url]) => ({ name, url, parse: parseFeed(name) }));

// ── Lobsters (RSS): links the community picked, each with its own discussion ──
export const parseLobsters = (xml: string): Raw[] =>
  blocks(xml, "item")
    .slice(0, 25)
    .flatMap((e) => {
      const link = text(e, "link");
      const title = stripHtml(text(e, "title"));
      if (!link || !title) return [];
      const discuss = text(e, "comments") || text(e, "guid") || null;
      const ax = arxivId(link);
      // "user@users.lobste.rs (user)" → "user"
      const by = text(e, "author");
      const author = /\(([^)]+)\)\s*$/.exec(by)?.[1] ?? (by.split("@")[0] || null);
      return [
        {
          id: ax ? `arxiv:${ax}` : `lobsters:${fnv1a(discuss ?? link)}`,
          kind: ax ? ("paper" as const) : ("discussion" as const),
          title,
          url: ax ? `https://arxiv.org/abs/${ax}` : cleanUrl(link),
          source: ax ? "arXiv" : "Lobsters",
          author,
          // Link posts carry only a "Comments" link as their description.
          summary: truncate(stripHtml(text(e, "description")).replace(/^\s*comments\s*$/i, ""), 600),
          publishedAt: Date.parse(text(e, "pubDate")) || Date.now(),
          points: null,
          comments: null,
          discussUrl: discuss,
        },
      ];
    });

export const lobsters: Source = { name: "Lobsters", url: "https://lobste.rs/t/ai.rss", parse: parseLobsters };

export const ALL_SOURCES: Source[] = [arxiv, ...hn, lobsters, ...releases, ...blogs];

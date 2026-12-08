import type { Item } from "../domain/model.ts";

/**
 * Who a post is "from", Twitter-style: a name, a handle and an avatar.
 *
 * Avatars are GitHub profile pictures, served through /av/<login>.webp. Only logins
 * we can vouch for are served: the accounts below, release repo owners, and owners of
 * repos and github.io sites that stories link to. Everyone else gets a monogram.
 */
export const SOURCE_LOGIN: Record<string, string> = {
  arXiv: "arXiv",
  "Hacker News": "HackerNews",
  Lobsters: "lobsters",
  "Simon Willison": "simonw",
  "Lilian Weng": "lilianweng",
  "Hugging Face": "huggingface",
  "GitHub Blog": "github",
  "Cloudflare Blog": "cloudflare",
  OpenAI: "openai",
  Anthropic: "anthropics",
  "Martin Fowler": "martinfowler",
  "Mitchell Hashimoto": "mitchellh",
  "Armin Ronacher": "mitsuhiko",
  "Hamel Husain": "hamelsmu",
  "Geoffrey Huntley": "ghuntley",
  "Kent Beck": "KentBeck",
  "Addy Osmani": "addyosmani",
  Bluesky: "bluesky-social",
  "Peter Steinberger": "steipete",
  "Jesse Vincent": "obra",
  "Steve Yegge": "steveyegge",
  "Harper Reed": "harperreed",
  "Thorsten Ball": "mrnugget",
  "Andrej Karpathy": "karpathy",
  "Eugene Yan": "eugeneyan",
  "Will Larson": "lethain",
  "David Crawshaw": "crawshaw",
  Interconnects: "natolambert",
  LangChain: "langchain-ai",
  "Answer.AI": "AnswerDotAI",
  "Fly.io": "superfly",
  Sourcegraph: "sourcegraph",
  antirez: "antirez",
  "Max Woolf": "minimaxir",
};

const DOMAIN_LOGIN: Record<string, string> = {
  "arxiv.org": "arXiv",
  "github.com": "github",
  "github.blog": "github",
  "simonwillison.net": "simonw",
  "anthropic.com": "anthropics",
  "claude.com": "anthropics",
  "docs.anthropic.com": "anthropics",
  "openai.com": "openai",
  "huggingface.co": "huggingface",
  "blog.cloudflare.com": "cloudflare",
  "developers.cloudflare.com": "cloudflare",
  "martinfowler.com": "martinfowler",
  "mitchellh.com": "mitchellh",
  "lucumr.pocoo.org": "mitsuhiko",
  "hamel.dev": "hamelsmu",
  "ghuntley.com": "ghuntley",
  "lilianweng.github.io": "lilianweng",
  "modelcontextprotocol.io": "modelcontextprotocol",
  "mistral.ai": "mistralai",
  "blog.google": "google",
  "developers.googleblog.com": "google",
  "deepmind.google": "google-deepmind",
  "ai.google.dev": "google",
  "microsoft.com": "microsoft",
  "devblogs.microsoft.com": "microsoft",
  "aws.amazon.com": "aws",
  "vercel.com": "vercel",
  "cursor.com": "getcursor",
  "replit.com": "replit",
  "sourcegraph.com": "sourcegraph",
  "zed.dev": "zed-industries",
  "deno.com": "denoland",
  "bun.sh": "oven-sh",
  "fly.io": "superfly",
  "langchain.com": "langchain-ai",
  "blog.langchain.dev": "langchain-ai",
  "datadoghq.com": "DataDog",
  "jetbrains.com": "JetBrains",
  "effect.website": "Effect-TS",
  "steipete.me": "steipete",
  "blog.fsck.com": "obra",
  "harper.blog": "harperreed",
  "thorstenball.com": "mrnugget",
  "karpathy.bearblog.dev": "karpathy",
  "karpathy.ai": "karpathy",
  "eugeneyan.com": "eugeneyan",
  "lethain.com": "lethain",
  "crawshaw.io": "crawshaw",
  "interconnects.ai": "natolambert",
  "blog.langchain.com": "langchain-ai",
  "answer.ai": "AnswerDotAI",
  "ampcode.com": "sourcegraph",
  "antirez.com": "antirez",
  "minimaxir.com": "minimaxir",
  "bsky.app": "bluesky-social",
};

export const domainOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const RESERVED = new Set(["orgs", "topics", "features", "marketplace", "settings", "sponsors", "about", "pricing", "enterprise", "login", "search", "collections", "trending", "apps"]);

/** The GitHub account behind a URL: github.com/<owner>/… or <owner>.github.io. */
export const githubOwner = (u: string): string | null => {
  try {
    const url = new URL(u);
    const host = url.hostname.replace(/^www\./, "");
    if (host === "github.com") {
      const owner = url.pathname.split("/")[1] ?? "";
      return LOGIN.test(owner) && !RESERVED.has(owner.toLowerCase()) ? owner : null;
    }
    const io = /^([a-z0-9-]+)\.github\.io$/i.exec(host)?.[1];
    return io && LOGIN.test(io) ? io : null;
  } catch {
    return null;
  }
};

/** Logins we always serve; repo owners linked from stories are checked against the database. */
export const STATIC_LOGINS = new Set([...Object.values(SOURCE_LOGIN), ...Object.values(DOMAIN_LOGIN)].map((l) => l.toLowerCase()));
export const isLogin = (s: string) => LOGIN.test(s);

const loginForDomain = (d: string) => {
  for (let host = d; host.includes("."); host = host.slice(host.indexOf(".") + 1)) if (DOMAIN_LOGIN[host]) return DOMAIN_LOGIN[host]!;
  return null;
};

export interface Who {
  /** The followable account: the item's source. */
  key: string;
  name: string;
  handle: string;
  /** GitHub login for the avatar, or null for a monogram. */
  login: string | null;
  /** Release marks are stored pictures, not /av/ avatars. */
  markOf?: Pick<Item, "id" | "image">;
  initials: string;
  hue: number;
  /** Papers are square, like an institution; people and sites are round. */
  square: boolean;
  /** Shown after the handle for community picks: "via Hacker News". */
  via: string | null;
}

const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s.-]/gu, " ")
    .split(/[\s.-]+/)
    .filter((w) => w && !/^(et|al|the|of|and|blog)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "·";
const hueOf = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
};

/** bsky.app/profile/<handle>/post/<rkey> → handle. */
export const bskyHandle = (u: string) => /^https:\/\/bsky\.app\/profile\/([^/]+)\//.exec(u)?.[1] ?? null;

const human = (a: string | null | undefined) => (a && !/(\[bot\]|-bot)$/i.test(a) ? a : null);

export const whoOf = (i: Item): Who => {
  const d = domainOf(i.url);
  if (i.kind === "paper") {
    const name = human(i.author) ?? "arXiv";
    return { key: i.source, name, handle: "arxiv.org", login: null, initials: initials(name), hue: hueOf(name), square: true, via: null };
  }
  if (i.kind === "release") {
    const [owner = i.source, repo = i.source] = i.source.split("/");
    return {
      key: i.source,
      name: repo,
      handle: `github.com/${owner}`,
      login: i.image?.kind === "mark" ? null : owner,
      ...(i.image?.kind === "mark" ? { markOf: i } : {}),
      initials: initials(repo),
      hue: hueOf(owner),
      square: false,
      via: null,
    };
  }
  if (i.source === "Bluesky") {
    // The person who posted, not the site they linked to.
    const handle = bskyHandle(i.discussUrl ?? i.url);
    const name = human(i.author) ?? handle ?? "Bluesky";
    return { key: i.source, name, handle: handle ? `@${handle}` : "bsky.app", login: null, initials: initials(name), hue: hueOf(handle ?? name), square: false, via: "Bluesky" };
  }
  if (i.kind === "discussion") {
    const owner = githubOwner(i.url);
    const repo = owner && d === "github.com" ? new URL(i.url).pathname.split("/").slice(1, 3).join("/") : null;
    const name = repo ?? d ?? i.source;
    return { key: i.source, name, handle: d, login: owner ?? loginForDomain(d), initials: initials(repo ? owner! : d.split(".")[0] ?? name), hue: hueOf(name), square: false, via: i.source };
  }
  const login = SOURCE_LOGIN[i.source] ?? loginForDomain(d) ?? githubOwner(i.url);
  return { key: i.source, name: i.source, handle: d, login, initials: initials(i.source), hue: hueOf(i.source), square: false, via: null };
};

/** The account a source stands for, for the stories tray and "sources to follow". */
export const whoOfSource = (source: string, sample: Item | { url: string; kind: Item["kind"] }): Who => {
  if (sample.kind === "release" && source.includes("/")) {
    const [owner, repo] = source.split("/") as [string, string];
    return { key: source, name: repo, handle: `github.com/${owner}`, login: owner, initials: initials(repo), hue: hueOf(owner), square: false, via: null };
  }
  const d = domainOf(sample.url);
  const handle = source === "arXiv" ? "arxiv.org" : source === "Hacker News" ? "news.ycombinator.com" : source === "Lobsters" ? "lobste.rs" : source === "Bluesky" ? "bsky.app" : d;
  return { key: source, name: source, handle, login: SOURCE_LOGIN[source] ?? loginForDomain(d), initials: initials(source), hue: hueOf(source), square: source === "arXiv", via: null };
};

import { describe, expect, test } from "bun:test";
import { classify, factoryScore, isRelevant } from "../src/domain/classify.ts";
import { refine } from "../src/ingest/pipeline.ts";
import { arxivId, canonicalUrl, parseAinews, parseArxiv, parseBluesky, parseFeed, parseGithubReleases, parseHn, releaseSummary, releaseTitle } from "../src/ingest/sources.ts";
import { whoOf } from "../src/render/people.ts";
import { decodeEntities, stripHtml } from "../src/ingest/xml.ts";

const ARXIV = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2501.01234v2</id>
    <updated>2025-01-03T10:00:00Z</updated>
    <published>2025-01-02T18:00:00Z</published>
    <title>Harness Matters: Evaluating Coding Agents
      on SWE-bench Verified</title>
    <summary>  We study how the agent harness &amp; tool design affect
      coding agents. </summary>
    <author><name>Ada Lovelace</name></author>
    <author><name>Alan Turing</name></author>
    <author><name>Grace Hopper</name></author>
    <link href="http://arxiv.org/abs/2501.01234v2" rel="alternate" type="text/html"/>
  </entry>
</feed>`;

const HN = JSON.stringify({
  hits: [
    { objectID: "42", title: "Show HN: An open-source agent harness for coding agents", url: "https://example.com/harness?utm_source=hn", author: "pg", points: 120, num_comments: 33, created_at_i: 1735689600 },
    { objectID: "43", title: "Paper: SWE-bench for agents", url: "https://arxiv.org/pdf/2501.01234", author: "x", points: 50, num_comments: 4, created_at_i: 1735689600 },
    { objectID: "44", title: null, url: null, created_at_i: 1 },
  ],
});

const GH = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.2.0</id>
    <updated>2026-11-30T12:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/openai/codex/releases/tag/v1.2.0"/>
    <title>v1.2.0</title>
    <content type="html">&lt;p&gt;Adds &lt;b&gt;sandbox&lt;/b&gt; profiles.&lt;/p&gt;</content>
    <author><name>octocat</name></author>
  </entry>
</feed>`;

const RSS = `<rss version="2.0"><channel><item>
  <title><![CDATA[Context engineering for coding agents]]></title>
  <link>https://blog.example.com/context?ref=rss</link>
  <description>&lt;p&gt;How we manage the context window of our agent harness.&lt;/p&gt;</description>
  <pubDate>Mon, 30 Nov 2026 09:00:00 GMT</pubDate>
  <dc:creator>Sam</dc:creator>
</item></channel></rss>`;

describe("xml", () => {
  test("decodes entities", () => expect(decodeEntities("a &amp; b &#x27;c&#39; &lt;")).toBe("a & b 'c' <"));
  test("strips html", () => expect(stripHtml("<p>Hi <b>there</b><script>x()</script></p>")).toBe("Hi there"));
});

describe("arXiv", () => {
  const [p] = parseArxiv(ARXIV);
  test("parses id, title, authors", () => {
    expect(p!.id).toBe("arxiv:2501.01234");
    expect(p!.url).toBe("https://arxiv.org/abs/2501.01234");
    expect(p!.title).toBe("Harness Matters: Evaluating Coding Agents on SWE-bench Verified");
    expect(p!.author).toBe("Ada Lovelace et al.");
    expect(p!.summary).toBe("We study how the agent harness & tool design affect coding agents.");
    expect(p!.publishedAt).toBe(Date.parse("2025-01-02T18:00:00Z"));
  });
  test("arxivId handles abs/pdf/html", () => {
    expect(arxivId("https://arxiv.org/pdf/2401.12345v3")).toBe("2401.12345");
    expect(arxivId("https://example.com")).toBeNull();
  });
});

describe("Hacker News", () => {
  const items = parseHn(HN);
  test("skips hits without titles", () => expect(items).toHaveLength(2));
  test("strips tracking params and keeps engagement", () => {
    expect(items[0]!.url).toBe("https://example.com/harness");
    expect(items[0]!.points).toBe(120);
    expect(items[0]!.discussUrl).toBe("https://news.ycombinator.com/item?id=42");
  });
  test("merges arXiv links onto the paper id", () => {
    expect(items[1]!.id).toBe("arxiv:2501.01234");
    expect(items[1]!.kind).toBe("paper");
  });
});

describe("GitHub releases", () => {
  const [r] = parseGithubReleases("openai/codex")(GH);
  test("parses a release", () => {
    expect(r!.id).toBe("gh:openai/codex@v1.2.0");
    expect(r!.title).toBe("codex v1.2.0");
    expect(r!.summary).toBe("Adds sandbox profiles.");
    expect(r!.trusted).toBe(true);
  });
});

describe("release titles", () => {
  test("decodes and de-duplicates names", () => {
    expect(releaseTitle("Effect-TS/effect", "effect@4.2.1", "effect@4.2.1")).toBe("effect@4.2.1");
    expect(releaseTitle("cloudflare/workers-sdk", "@cloudflare/vite-plugin@1.72.1", "@cloudflare/vite-plugin@1.72.1")).toBe("@cloudflare/vite-plugin@1.72.1");
    expect(releaseTitle("openai/codex", "v1.2.0", "Release v1.2.0")).toBe("codex v1.2.0");
    expect(releaseTitle("x/tool", "v2", "Big rewrite")).toBe("tool v2: Big rewrite");
  });
  test("skips prereleases", () => expect(parseGithubReleases("a/b")(GH.replace(/v1\.2\.0/g, "v1.3.0-alpha.1"))).toHaveLength(0));
});

describe("RSS", () => {
  const [p] = parseFeed("Example")(RSS);
  test("parses CDATA title, canonical link, author", () => {
    expect(p!.title).toBe("Context engineering for coding agents");
    expect(p!.url).toBe("https://blog.example.com/context");
    expect(p!.author).toBe("Sam");
    expect(p!.kind).toBe("post");
  });
});

describe("classification & ranking", () => {
  test("relevant agent work is kept and tagged", () => {
    const c = classify("Context engineering for coding agents", "How we manage the context window of our agent harness.");
    expect(c.tags).toContain("harness");
    expect(c.tags).toContain("context");
    expect(isRelevant(c)).toBe(true);
  });
  test("off-topic posts are dropped", () => {
    expect(isRelevant(classify("My favourite sourdough recipe", "Flour, water, salt."))).toBe(false);
    expect(refine(parseFeed("x")(RSS.replace(/Context engineering for coding agents/, "Sourdough").replace(/How we.*harness\./, "bread")))).toHaveLength(0);
  });
  test("fresher items outrank identical older ones", () => {
    const base = { relevance: 8, points: 10, comments: 2, kind: "paper" as const };
    const now = Date.now();
    expect(factoryScore({ ...base, publishedAt: now }, now)).toBeGreaterThan(factoryScore({ ...base, publishedAt: now - 30 * 864e5 }, now));
  });
  test("canonicalUrl drops fragments and utm", () => expect(canonicalUrl("https://a.dev/x/?utm_medium=y&q=1#top")).toBe("https://a.dev/x/?q=1"));
});

describe("releaseSummary", () => {
  test("keeps the substance of a GitHub changelog and drops credits and noise", () => {
    const body = `<h2>What's Changed</h2><h3>Features</h3><ul>
<li>feat(automations): select multiple events with searchable provider labels by <a href="https://github.com/ak684">@ak684</a> in <a href="https://github.com/x/y/pull/19462">#19462</a></li>
<li>fix(settings): stop combobox chevron from covering clear button by @alaettin10 in https://github.com/x/y/pull/20133</li>
<li>chore(deps-dev): bump @types/react from 19.3.2 to 19.3.3 by @dependabot[bot] in #20240</li>
<li>@newperson made their first contribution in #20001</li></ul>
<p><strong>Full Changelog</strong>: https://github.com/x/y/compare/1.48.0...1.49.0</p>`;
    expect(releaseSummary(body)).toBe("Select multiple events with searchable provider labels. Stop combobox chevron from covering clear button.");
  });
  test("falls back to plain text when there are no bullets", () => {
    expect(releaseSummary("<p>Bug fixes and performance improvements.</p><p>Full Changelog: https://x/compare/a...b</p>")).toBe("Bug fixes and performance improvements.");
  });
});

describe("releaseSummary: changesets", () => {
  test("keeps the change, drops credits, hashes and dependency bumps", () => {
    const html = `<h3>Patch Changes</h3><ul>
      <li><a href="#">#11608</a> <a href="#"><code>abc1234</code></a> Thanks <a href="#">@someone</a>! - Fix Stream.timeout when the upstream never emits.</li>
      <li>Updated dependencies [<a href="#"><code>137488f</code></a>]:<ul><li>effect@4.2.1</li></ul></li>
    </ul>`;
    expect(releaseSummary(html)).toBe("Fix Stream.timeout when the upstream never emits.");
  });
  test("a release of only credits has no summary", () => {
    expect(releaseSummary(`<ul><li>@alice for #10970.</li><li>@bob for #11520, #11613.</li></ul>`)).toBe("");
  });
});

describe("Bluesky", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const post = (over: Record<string, unknown> = {}, record: Record<string, unknown> = {}) => ({
    uri: "at://did:plc:abc123/app.bsky.feed.post/3lxyzrkey",
    author: { handle: "dev.example.com", displayName: "Dana Dev" },
    record: { text: "Our coding agents now open every pull request in the software factory; humans review the specs.", createdAt: "2026-12-07T09:00:00Z", langs: ["en"], ...record },
    likeCount: 42,
    replyCount: 7,
    ...over,
  });
  const body = (...posts: unknown[]) => JSON.stringify({ posts });

  test("a post becomes a discussion that links to the thread", () => {
    const [r] = parseBluesky(body(post()), now);
    expect(r!.id).toStartWith("bsky:");
    expect(r!.kind).toBe("discussion");
    expect(r!.source).toBe("Bluesky");
    expect(r!.author).toBe("Dana Dev");
    expect(r!.url).toBe("https://bsky.app/profile/dev.example.com/post/3lxyzrkey");
    expect(r!.discussUrl).toBe(r!.url);
    expect(r!.points).toBe(42);
    expect(r!.comments).toBe(7);
  });

  test("a shared link becomes the story's link and its card the summary", () => {
    const [r] = parseBluesky(body(post({ embed: { $type: "app.bsky.embed.external#view", external: { uri: "https://blog.example.com/factory?utm_source=bsky", title: "The factory", description: "How we ship" } } })), now);
    expect(r!.url).toBe("https://blog.example.com/factory");
    expect(r!.summary).toBe("The factory. How we ship");
    expect(r!.discussUrl).toBe("https://bsky.app/profile/dev.example.com/post/3lxyzrkey");
  });

  test("a link in the text is used when there is no card", () => {
    const [r] = parseBluesky(body(post({}, { facets: [{ features: [{ $type: "app.bsky.richtext.facet#link", uri: "https://arxiv.org/abs/2512.01234" }] }] })), now);
    expect(r!.url).toBe("https://arxiv.org/abs/2512.01234");
  });

  test("skips replies, stale, unpopular, short and non-English posts", () => {
    const out = parseBluesky(
      body(
        post({}, { reply: { parent: {} } }),
        post({}, { createdAt: "2026-10-01T00:00:00Z" }),
        post({ likeCount: 2 }),
        post({}, { text: "claude code!" }),
        post({}, { langs: ["ja"] }),
      ),
      now,
    );
    expect(out).toHaveLength(0);
  });

  test("the person who posted is the author, not the linked site", () => {
    const [r] = parseBluesky(body(post({ embed: { external: { uri: "https://github.com/acme/tool", title: "acme/tool" } } })), now);
    const w = whoOf({ ...refine([r!])[0]!, image: null, dead: false, slides: null });
    expect(w.name).toBe("Dana Dev");
    expect(w.handle).toBe("@dev.example.com");
    expect(w.via).toBe("Bluesky");
  });
});

describe("AINews", () => {
  const feed = (title: string) => `<rss><channel><item><title>${title}</title><link>https://news.smol.ai/issues/26-12-07</link><description>Coding agents and Claude Code dominated AI Twitter.</description><pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>`;
  test("drops the prefix", () => expect(parseAinews(feed("[AINews] Harness engineering goes mainstream"))[0]!.title).toBe("Harness engineering goes mainstream"));
  test("skips quiet days", () => expect(parseAinews(feed("not much happened today"))).toHaveLength(0));
});

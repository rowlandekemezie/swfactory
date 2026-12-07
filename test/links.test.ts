import { describe, expect, test } from "bun:test";
import { cleanUrl, judge, toggleSlash } from "../src/ingest/links.ts";
import { canonicalUrl, parseFeed, parseLobsters } from "../src/ingest/sources.ts";

describe("link verdicts", () => {
  const url = "https://huggingface.co/blog/agentic-evals";
  test("404 and 410 are dead", () => {
    expect(judge(url, { status: 404, final: url })).toEqual({ status: 404, dead: true, moved: null });
    expect(judge(url, { status: 410, final: url }).dead).toBe(true);
  });
  test("blocked, rate-limited, down or unreachable prove nothing", () => {
    for (const status of [0, 403, 429, 500, 503]) expect(judge(url, { status, final: url })).toEqual({ status, dead: false, moved: null });
  });
  test("a deep link that lands on the home page is a soft 404", () => {
    expect(judge(url, { status: 200, final: "https://huggingface.co/" }).dead).toBe(true);
    // ...but a home page link that stays home is fine
    expect(judge("https://pipod.dev", { status: 200, final: "https://pipod.dev/" }).dead).toBe(false);
  });
  test("a move to a new address is followed", () => {
    expect(judge("https://blog.github.com/a/b", { status: 200, final: "https://github.blog/a/b/?utm_source=x" })).toEqual({ status: 200, dead: false, moved: "https://github.blog/a/b/" });
  });
  test("trailing slash, www and http→https are not moves", () => {
    expect(judge("http://www.example.com/post", { status: 200, final: "https://example.com/post/" }).moved).toBeNull();
  });
  test("a redirect to a login wall keeps the original link", () => {
    expect(judge("https://medium.com/@a/post-123", { status: 200, final: "https://medium.com/m/global-identity-2?redirectUrl=x" }).moved).toBeNull();
  });
  test("toggleSlash", () => {
    expect(toggleSlash("https://simonwillison.net/2026/Dec/4/november")).toBe("https://simonwillison.net/2026/Dec/4/november/");
    expect(toggleSlash("https://simonwillison.net/2026/Dec/4/november/")).toBe("https://simonwillison.net/2026/Dec/4/november");
    expect(toggleSlash("https://a.dev/")).toBeNull();
    expect(toggleSlash("https://a.dev/x?id=1")).toBeNull();
  });
});

describe("feed links are stored as published", () => {
  const rss = (link: string) => `<rss><channel><item><title>Agent harness design</title><link>${link}</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  test("the trailing slash survives, tracking does not", () => {
    const [r] = parseFeed("Blog")(rss("https://simonwillison.net/2026/Dec/4/november/?utm_source=rss#top"));
    expect(r!.url).toBe("https://simonwillison.net/2026/Dec/4/november/");
  });
  test("identity still ignores the slash, so stored items keep their ids", () => {
    const [a] = parseFeed("Blog")(rss("https://simonwillison.net/2026/Dec/4/november/"));
    const [b] = parseFeed("Blog")(rss("https://simonwillison.net/2026/Dec/4/november"));
    expect(a!.id).toBe(b!.id);
    expect(canonicalUrl("https://a.dev/x/")).toBe("https://a.dev/x");
    expect(cleanUrl("https://a.dev/x/?ref=hn")).toBe("https://a.dev/x/");
  });
});

describe("Lobsters", () => {
  const xml = `<rss><channel>
    <item><title>Notes on agent harnesses</title><link>https://mitchellh.com/writing/harness</link><guid>https://lobste.rs/s/abc123</guid>
      <author>alice@users.lobste.rs (alice)</author><pubDate>Sat, 05 Dec 2026 09:00:00 -0000</pubDate>
      <comments>https://lobste.rs/s/abc123/notes_on_agent_harnesses</comments><description>&lt;p&gt;&lt;a href="https://lobste.rs/s/abc123"&gt;Comments&lt;/a&gt;&lt;/p&gt;</description></item>
    <item><title>A coding agent paper</title><link>https://arxiv.org/abs/2612.01234</link><guid>https://lobste.rs/s/def456</guid><pubDate>Sat, 05 Dec 2026 08:00:00 -0000</pubDate></item>
  </channel></rss>`;
  const [story, paper] = parseLobsters(xml);
  test("stories are discussions that credit Lobsters", () => {
    expect(story).toMatchObject({ kind: "discussion", source: "Lobsters", url: "https://mitchellh.com/writing/harness", author: "alice", summary: "", comments: null, discussUrl: "https://lobste.rs/s/abc123/notes_on_agent_harnesses" });
  });
  test("arXiv links merge with the paper", () => expect(paper).toMatchObject({ id: "arxiv:2612.01234", kind: "paper", source: "arXiv" }));
});

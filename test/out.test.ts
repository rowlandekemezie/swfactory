import { describe, expect, test } from "bun:test";
import { POSTHOG, posthogTarget } from "../src/analytics.ts";
import { out } from "../src/lib/out.ts";

describe("outbound links", () => {
  test("articles carry utm_source", () => expect(out("https://simonwillison.net/2026/Dec/7/llm/")).toBe("https://simonwillison.net/2026/Dec/7/llm/?utm_source=swfactory"));
  test("keeps existing params and the fragment", () => expect(out("https://blog.example.com/p?id=3#notes")).toBe("https://blog.example.com/p?id=3&utm_source=swfactory#notes"));
  test("never overrides a publisher's own utm_source", () => expect(out("https://x.dev/a?utm_source=rss")).toBe("https://x.dev/a?utm_source=rss"));
  test("papers, code, threads and social posts stay clean", () => {
    for (const u of ["https://arxiv.org/abs/2512.01234", "https://github.com/anthropics/claude-code/releases/tag/v2", "https://news.ycombinator.com/item?id=1", "https://lobste.rs/s/abc", "https://bsky.app/profile/a.b/post/c", "https://www.youtube.com/watch?v=x"])
      expect(out(u)).toBe(u);
  });
  test("garbage in, garbage out", () => expect(out("not a url")).toBe("not a url"));
});

describe("PostHog proxy", () => {
  test("ingestion and assets go to the project's region", () => {
    expect(posthogTarget(new URL("https://swfactory.org/ph/i/v0/e/?ip=0"))).toBe(`https://${POSTHOG.region}.i.posthog.com/i/v0/e/?ip=0`);
    expect(posthogTarget(new URL("https://swfactory.org/ph/static/recorder.js?v=1"))).toBe(`https://${POSTHOG.region}-assets.i.posthog.com/static/recorder.js?v=1`);
  });
});

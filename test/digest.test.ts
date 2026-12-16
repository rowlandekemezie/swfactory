import { describe, expect, test } from "bun:test";
import { factoryScore, strength, titleNamesTopic, titleOnTopic } from "../src/domain/classify.ts";
import { CLOSING, draftThread, OPENER, TAKE, weekBrief, weekRange, weekRest, weekScore, weekTop, xLength } from "../src/domain/digest.ts";
import type { Item } from "../src/domain/model.ts";

const NOW = Date.UTC(2026, 11, 16, 9);
const H = 3_600_000;
let seq = 0;
const item = (o: Partial<Item> & Pick<Item, "kind">): Item => ({
  id: `t:${++seq}`, title: `Story ${seq}`, url: `https://example.com/${seq}`, source: "Example", author: null, summary: "",
  tags: ["harness"], publishedAt: NOW - 24 * H, ingestedAt: NOW, relevance: 5, points: null, comments: null, discussUrl: null, ...o,
});

describe("the week's top stories", () => {
  test("strongest first, regardless of which day of the week", () => {
    const old = item({ kind: "post", relevance: 9, publishedAt: NOW - 6 * 24 * H });
    const fresh = item({ kind: "post", relevance: 6, publishedAt: NOW - H });
    expect(weekTop([fresh, old], NOW).map((i) => i.id)).toEqual([old.id, fresh.id]);
    expect(factoryScore(old, NOW)).toBeLessThan(factoryScore(fresh, NOW)); // the feed would say the opposite
  });
  test("only the last seven days", () => {
    const stale = item({ kind: "post", relevance: 12, publishedAt: NOW - 8 * 24 * H });
    expect(weekTop([stale, item({ kind: "post" })], NOW)).toHaveLength(1);
  });
  test("at most two of each kind, so papers can't fill it on keywords alone", () => {
    const papers = Array.from({ length: 6 }, () => item({ kind: "paper", relevance: 12 }));
    const thread = item({ kind: "discussion", source: "Hacker News", title: "Ask HN: Coding agents in CI?", relevance: 4, points: 40, comments: 10 });
    const post = item({ kind: "post", relevance: 4 });
    const top = weekTop([...papers, thread, post], NOW);
    expect(top.filter((i) => i.kind === "paper")).toHaveLength(2);
    expect(top.map((i) => i.id)).toContain(thread.id);
    expect(top.map((i) => i.id)).toContain(post.id);
  });
  test("one release per repo", () => {
    const a = item({ kind: "release", source: "openai/codex", relevance: 9 });
    const b = item({ kind: "release", source: "openai/codex", relevance: 8 });
    const c = item({ kind: "release", source: "anthropics/claude-code", relevance: 7 });
    expect(weekTop([a, b, c], NOW).map((i) => i.id)).toEqual([a.id, c.id]);
  });
  test("each link once: an HN thread about a post we also carry", () => {
    const blog = item({ kind: "post", relevance: 6, url: "https://blog.dev/p/agents/" });
    const hn = item({ kind: "discussion", source: "Hacker News", title: "How we run coding agents", relevance: 6, points: 300, comments: 120, url: "https://www.blog.dev/p/agents" });
    expect(weekTop([blog, hn], NOW).map((i) => i.id)).toEqual([hn.id]);
  });
  test("no Bluesky posts as headlines", () => {
    const sky = item({ kind: "discussion", id: "bsky:abc", source: "Bluesky", relevance: 12 });
    expect(weekTop([sky], NOW)).toHaveLength(0);
    expect(weekRest([sky], [], NOW)).toHaveLength(1); // still listed with the rest of the week
  });
  test("a thread's title has to name the topic outright to make the week", () => {
    const toy = item({ kind: "discussion", source: "Hacker News", title: "Show HN: RDUI – Reaction Diffusion Sandbox (WebGPU)", relevance: 7, points: 25, comments: 4 });
    expect(titleOnTopic(toy.title)).toBe(true); // "sandbox" lets it into the feed...
    expect(weekTop([toy], NOW)).toHaveLength(0); // ...but not into the top five
    expect(weekRest([toy], [], NOW)).toHaveLength(0); // ...or the rest of the week
  });
  test("titleNamesTopic: AI, agents, code, model names and words that mean one thing here", () => {
    for (const t of ["The State of Context Engineering", "Benchmarking Opus 5 on SlopCodeBench", "Ask HN: Why doesn't Anthropic ship a software factory?", "Show HN: An MCP server for Postgres", "LLMs write my tests now"])
      expect(titleNamesTopic(t)).toBe(true);
    for (const t of ["Firecracker VM Escape: PwnEscape Part 2", "Gitbook Breached", "Show HN: Gauge – Open-Source CLI to recursively improve your docs"])
      expect(titleNamesTopic(t)).toBe(false);
  });
  test("the rest of the week leaves out the picks", () => {
    const xs = Array.from({ length: 8 }, () => item({ kind: "post" }));
    const top = weekTop(xs, NOW);
    expect(weekRest(xs, top, NOW).some((i) => top.includes(i))).toBe(false);
  });
  test("weekScore is the factory score without decay", () => {
    const i = item({ kind: "discussion", relevance: 8.5, points: 110, comments: 142 });
    expect(weekScore(i)).toBe(Math.round(Math.min(99, strength(i) * 6)));
    expect(weekScore(i)).toBe(factoryScore({ ...i, publishedAt: NOW }, NOW));
  });
});

describe("the draft thread", () => {
  const picks = [
    item({ kind: "discussion", source: "Hacker News", title: "Ask HN: Why doesn't Anthropic ship a software factory?", points: 110, comments: 142, url: "https://news.ycombinator.com/item?id=50859956" }),
    item({ kind: "paper", source: "arXiv", title: "CyberPlayground: A Controllable Benchmark for Repository-Level Agentic Vulnerability Discovery ".repeat(4), url: "https://arxiv.org/abs/2612.18102" }),
    item({ kind: "post", source: "⚡️ Latent Space", title: "⚡️ The State of Agentic Commerce — Jan Čurn, CEO of Apify", url: "https://latent.space/p/apify" }),
  ];
  const posts = draftThread(picks, NOW, "https://swfactory.org");

  test("the author's opener and closing, verbatim, around one reply per story", () => {
    expect(posts).toHaveLength(picks.length + 2);
    expect(posts[0]).toBe(`this week in AI coding agents (Dec 9–16): what swfactory ranked highest, and what I think.\n\n${TAKE}`);
    expect(posts[0]!.startsWith(OPENER("Dec 9–16"))).toBe(true);
    expect(posts.at(-1)).toBe(CLOSING("https://swfactory.org"));
    expect(posts.at(-1)).toBe("the rest of the week, ranked: https://swfactory.org/week\n\nwhat did I miss?");
  });
  test("the brief: notes to react to, one question, and the thread with counts", () => {
    const withGist = [{ ...picks[0]!, summary: "A Hacker News poster asks why Anthropic has not released a software factory. Many teams build their own." }, ...picks.slice(1)];
    const brief = weekBrief(withGist, NOW, "https://swfactory.org");
    expect(brief).toContain(`what's your take on "Ask HN: Why doesn't Anthropic ship a software factory?"\n`); // no "?"?
    const plain = weekBrief([{ ...picks[0]!, title: "Hinge: long-horizon agents" }], NOW, "https://swfactory.org");
    expect(plain).toContain(`what's your take on "Hinge: long-horizon agents"?\n`);
    expect(brief).toContain("   A Hacker News poster asks why Anthropic has not released a software factory.");
    expect(brief).not.toContain("Many teams build their own"); // one sentence, not the whole summary
    expect(brief).toContain(`--- 1 of ${picks.length + 2} · `);
    expect(brief).not.toContain("TOO LONG");
    expect(weekBrief([], NOW, "https://swfactory.org")).toContain("a quiet week");
  });
  test("each reply carries its link and where it came from", () => {
    expect(posts[1]).toContain("https://news.ycombinator.com/item?id=50859956");
    expect(posts[1]).toContain("Hacker News · 110 points, 142 comments");
    expect(posts[2]).toContain("arXiv paper");
  });
  test("every post fits in 280, long titles cut with an ellipsis", () => {
    for (const p of posts) expect(xLength(p)).toBeLessThanOrEqual(280);
    expect(posts[2]).toContain("…");
  });
  test("X's counting: links are 23, emoji and ellipses 2", () => {
    expect(xLength("see https://example.com/a/very/long/path/that/goes/on/and/on")).toBe(4 + 23);
    expect(xLength("⚡️")).toBe(2);
    expect(xLength("a — b · c")).toBe(9);
    expect(xLength("…")).toBe(2);
  });
  test("the date range reads naturally across months", () => {
    expect(weekRange(NOW)).toBe("Dec 9–16");
    expect(weekRange(Date.UTC(2026, 11, 3))).toBe("Nov 26 – Dec 3");
  });
});

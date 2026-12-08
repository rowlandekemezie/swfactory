import { describe, expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import { makeCarousel, pageText, validate } from "../src/ingest/carousel.ts";

const ABSTRACT =
  "Coding agents often fail on long tasks because their context fills with stale tool output. We study compaction strategies on 1,204 SWE-bench Verified tasks. Summarizing old turns raises the resolve rate from 38.2% to 46.9%, while dropping them lowers it to 31%. We release the harness and logs.";
const TITLE = "Compaction Strategies for Long-Horizon Coding Agents";

const good = {
  hook: "Does summarizing old turns help a coding agent finish long tasks?",
  stat_value: "46.9%",
  stat_label: "resolve rate with summarized history",
  problem: "Long tasks fill an agent's context with stale tool output, and the agent loses track of what it was doing.",
  steps: ["Run the same agent on 1,204 SWE-bench Verified tasks", "Swap only the compaction strategy", "Compare resolve rates"],
  result: "Summarizing old turns raised the resolve rate from 38.2% to 46.9%; dropping them lowered it to 31%.",
  why: "How a harness compacts context matters as much as the model behind it.",
  caption: "Summarize, don't drop: compaction strategy moved resolve rate by nearly nine points on long tasks.",
};

describe("carousel validation", () => {
  test("accepts a carousel that only restates the source", () => {
    const v = validate(good, ABSTRACT, TITLE);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.carousel.stat).toEqual({ value: "46.9%", label: "resolve rate with summarized history" });
  });

  test("rejects numbers the source never states", () => {
    const v = validate({ ...good, result: "Summarizing raised the resolve rate to 52.4%." }, ABSTRACT, TITLE);
    expect(v).toEqual({ ok: false, why: "numbers-not-in-source 52.4" });
  });

  test("lets small counts through and reads 1,204 as 1204", () => {
    expect(validate({ ...good, steps: ["Pick 3 strategies", "Run 1204 tasks each", "Compare"] }, ABSTRACT, TITLE).ok).toBe(true);
  });

  test("drops an invented stat but keeps the carousel", () => {
    const v = validate({ ...good, stat_value: "3x", stat_label: "faster" }, ABSTRACT, TITLE);
    expect(v.ok && v.carousel.stat).toBe(null);
    const year = validate({ ...good, stat_value: "2025", stat_label: "the year" }, `${ABSTRACT} In 2025.`, TITLE);
    expect(year.ok && year.carousel.stat).toBe(null);
  });

  test("accepts a question or a claim as the hook, never the title", () => {
    const statement = validate({ ...good, hook: "Summarizing old turns helps." }, ABSTRACT, TITLE);
    expect(statement.ok && statement.carousel.hook).toBe("Summarizing old turns helps");
    expect(validate({ ...good, hook: `${TITLE}?` }, ABSTRACT, TITLE)).toEqual({ ok: false, why: "hook-is-title" });
  });

  test("rejects text that stops mid-sentence, allows issue numbers", () => {
    expect(validate({ ...good, hook: "How does it decide which model handles each step without spending more than it" }, ABSTRACT, TITLE).ok).toBe(false);
    expect(validate({ ...good, steps: [...good.steps.slice(0, 2), "Accept a score of 3 or more,"] }, ABSTRACT, TITLE).ok).toBe(false);
    expect(validate({ ...good, result: "Summarizing old turns raised the resolve rate from 38.2% to 46.9% on the" }, ABSTRACT, TITLE).ok).toBe(false);
    expect(validate({ ...good, steps: [...good.steps.slice(0, 2), "Compare resolve rates on PR #4"] }, ABSTRACT, TITLE).ok).toBe(true);
  });

  test("rejects hype, emoji and padding", () => {
    expect(validate({ ...good, why: "A groundbreaking result for every team building agents today." }, ABSTRACT, TITLE).ok).toBe(false);
    expect(validate({ ...good, caption: "Compaction matters a lot for coding agents 🚀 read it" }, ABSTRACT, TITLE).ok).toBe(false);
    expect(validate({ ...good, problem: "x".repeat(400) }, ABSTRACT, TITLE).ok).toBe(false);
    expect(validate({ ...good, steps: ["one step only here"] }, ABSTRACT, TITLE).ok).toBe(false);
  });
});

describe("page text", () => {
  test("keeps the article and drops the chrome", () => {
    const html = `<html><body><nav>Home Blog</nav><header>Site</header><article><h1>Title</h1><p>First &amp; second.</p><script>x()</script><p>Third</p></article><footer>©</footer></body></html>`;
    expect(pageText(html)).toBe("Title\nFirst & second.\nThird");
  });
});

describe("makeCarousel", () => {
  const paper = { id: "arxiv:2612.00001", kind: "paper" as const, title: TITLE, url: "https://arxiv.org/abs/2612.00001", summary: ABSTRACT };
  // No network in tests: the arXiv fetch fails and the stored abstract is used.
  const offline = <A>(e: Effect.Effect<A>) => {
    const real = globalThis.fetch;
    globalThis.fetch = (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    return Effect.runPromise(e).finally(() => (globalThis.fetch = real));
  };

  test("accepts a model reply that arrives as a JSON string", async () => {
    const out = await offline(makeCarousel(paper, () => Effect.succeed({ model: "m", output: { response: "```json\n" + JSON.stringify(good) + "\n```" } })));
    expect(out.tag).toBe("made");
    if (out.tag === "made") expect(out.carousel.from).toBe("abstract");
  });

  test("reads chat-completion replies and records which model wrote the slides", async () => {
    const output = { choices: [{ message: { role: "assistant", content: JSON.stringify(good) } }] };
    const out = await offline(makeCarousel(paper, () => Effect.succeed({ model: "@cf/moonshotai/kimi-k2.5", output, note: "first failed" })));
    expect(out.tag === "made" && [out.carousel.model, out.note]).toEqual(["@cf/moonshotai/kimi-k2.5", "first failed"]);
  });

  test("skips promos and strips stray punctuation from hooks", async () => {
    expect(await offline(makeCarousel({ ...paper, title: "November sponsors-only newsletter" }, () => Effect.die("not called")))).toEqual({ tag: "none", why: "promo" });
    const v = validate({ ...good, hook: ": Summarizing old turns helps." }, ABSTRACT, TITLE);
    expect(v.ok && v.carousel.hook).toBe("Summarizing old turns helps");
  });

  test("retries later when the model call fails, gives up when the reply is bad", async () => {
    expect((await offline(makeCarousel(paper, () => Effect.fail(new Error("503"))))).tag).toBe("retry");
    expect(await offline(makeCarousel(paper, () => Effect.succeed({ model: "@cf/x/m", output: { response: { ...good, hook: "no" } } })))).toEqual({ tag: "none", why: "hook-length 2 after repair (m)" });
  });

  test("sends a failed draft back once with the reason, and keeps the repaired one", async () => {
    const seen: unknown[][] = [];
    const replies = [{ ...good, steps: ["a step that is fine", "another fine step", "a third", "a fourth", "a fifth"] }, good];
    const out = await offline(makeCarousel(paper, (messages) => (seen.push(messages), Effect.succeed({ model: "@cf/x/m", output: { response: replies[seen.length - 1] } }))));
    expect(out.tag === "made" && out.note).toBe("repaired once");
    expect(seen.length).toBe(2);
    expect(String((seen[1]!.at(-1) as { content: string }).content)).toContain("steps 5");
  });
});

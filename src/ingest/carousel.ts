import * as Effect from "effect/Effect";
import type { Carousel, Item } from "../domain/model.ts";
import { readUntil, skipPreview } from "./images.ts";
import { blocks, decodeEntities, text } from "./xml.ts";

/**
 * Carousels: a six-slide explainer per story, written by a model from the source text
 * (a paper's abstract, or the article itself), then checked before anyone sees it.
 *
 * The checks are the point. The model may only restate the source: every number it
 * writes must appear in the source text, the lengths must fit a slide, and the hook
 * must not repeat the title. A carousel that fails is not shown; the post falls back
 * to its picture or plain text.
 */
/**
 * Tried in order until one answers. DeepSeek V4.1 Flash needs the Workers Paid plan;
 * Gemma 4 runs on any plan. Each turns its thinking pass off: the slides need none.
 * Llama 3.3 is deliberately not here: its slides were too loose to publish.
 */
export const MODELS: ReadonlyArray<{ id: string; opts: Record<string, unknown> }> = [
  { id: "@cf/deepseek-ai/deepseek-v4.1-flash-1017", opts: { reasoning_effort: "none" } },
  { id: "@cf/google/gemma-4-26b-a4b-it", opts: { chat_template_kwargs: { enable_thinking: false } } },
];
/** Sponsor mail, job posts and event plugs have nothing to explain. */
const PROMO = /\b(sponsors?(-only)?|newsletter|giveaway|webinar|we'?re hiring|job openings?|meetup)\b/i;
const UA = "Mozilla/5.0 (compatible; swfactory.org-carousels/1.0; +https://swfactory.org/about)";

export interface SourceText {
  text: string;
  /** Where the text came from, shown on the last slide. */
  from: "abstract" | "article" | "summary";
}

/** What the model must return. Kept flat: small models follow flat schemas more reliably. */
export const SCHEMA = {
  type: "object",
  properties: {
    hook: { type: "string", description: "The cover line: a question a software engineer would ask that this source answers, or its most surprising claim in a few words. Under 90 characters. Not the title." },
    stat_value: { type: "string", description: "The single most telling number in the source, copied exactly as written (e.g. 41%, 3.2x, 12,000). Empty string if the source states none." },
    stat_label: { type: "string", description: "What that number measures, at most 8 words. Empty string if there is no number." },
    problem: { type: "string", description: "The problem or question the work addresses. One or two sentences, at most 220 characters." },
    steps: { type: "array", minItems: 3, maxItems: 3, items: { type: "string", maxLength: 140 }, description: "How it works, as exactly 3 short steps in order, each at most 110 characters." },
    result: { type: "string", description: "What they found, built or shipped. One or two sentences, at most 220 characters." },
    why: { type: "string", description: "Why it matters to engineers building with coding agents. One or two sentences, at most 220 characters." },
    caption: { type: "string", description: "Your own one or two sentence summary for a social post, at most 200 characters. Not a quote, not a figure caption, no hashtags." },
  },
  required: ["hook", "stat_value", "stat_label", "problem", "steps", "result", "why", "caption"],
} as const;

/** Sent back with a draft that failed a check, so the model can fix it once. */
const repair = (why: string) =>
  `Your JSON failed a check: ${why}. The rules: hook 12 to 100 characters and not the title; exactly 3 steps of 6 to 140 characters each; problem, result and why 24 to 260 characters; caption 24 to 220 characters; every number must appear in the source; no hype words, exclamation marks, hashtags or emoji. Reply with the corrected JSON only.`;

const SYSTEM = `You write six-slide explainers for software engineers who build with coding agents.
Rules:
- Explain the main subject the title names: what it is, how it works, what it found or shipped. Ignore navigation, demos, sample transcripts, related posts and asides on the page.
- The hook is the cover line. Never repeat or lightly reword the title; ask what a builder would want answered, or state the single most surprising fact.
- Each step is one complete, self-contained sentence in the order things happen.
- Use only facts stated in the source text. Never add numbers, names, benchmarks, dates or results that are not in it.
- Copy numbers exactly as the source writes them.
- Plain, concrete words. No hype, no emoji, no hashtags, no exclamation marks.
- Do not start with "This paper" or "The authors" in every field; vary it.
- If the source is thin, keep the fields short rather than padding them.
Reply with JSON only.`;

const KIND_NAME: Record<Item["kind"], string> = { paper: "research paper (abstract)", post: "blog post", discussion: "article shared on Hacker News", release: "release notes" };

export const prompt = (i: Pick<Item, "kind" | "title" | "url">, src: SourceText) => [
  { role: "system", content: SYSTEM },
  {
    role: "user",
    content: `Kind: ${KIND_NAME[i.kind]}\nTitle: ${i.title}\nURL: ${i.url}\n\nSource text:\n"""\n${src.text}\n"""`,
  },
];

// ── validation ────────────────────────────────────────────────────────────
const clean = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/\s+/g, " ")
        .replace(/^["'\s]+|["'\s]+$/g, "")
        .trim()
    : "";
const BANNED = /\b(as an ai|language model|i cannot|i can't|groundbreaking|revolutionary|game[- ]chang|cutting[- ]edge|delve|unlock the power)\b|!|(?:^|\s)#[a-z]|\p{Extended_Pictographic}/iu;
/** Text that stops mid-thought: a trailing comma or colon, or a last word that cannot end a sentence. */
const CUT = /[,;:\-–—]$|\b(a|an|the|to|of|and|or|but|which|with|for|than|in|on|by|as|at|from|into|its|their)$/i;
const SENTENCE_END = /[.?)"'”’]$/;

/** Numbers written with digits, normalized: "12,000" → "12000". */
const numbers = (s: string) => [...s.replace(/(\d),(?=\d{3}\b)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
/** Small counts ("3 steps", "pass@1") are fine to write freely; anything else must be in the source. */
const unsupported = (field: string, source: Set<string>) => numbers(field).filter((n) => !(Number(n) < 10 && !n.includes(".")) && !source.has(n));

export type Verdict = { ok: true; carousel: Omit<Carousel, "from" | "model" | "at"> } | { ok: false; why: string };

export const validate = (raw: unknown, sourceText: string, title: string): Verdict => {
  if (!raw || typeof raw !== "object") return { ok: false, why: "not-json" };
  const r = raw as Record<string, unknown>;
  const c = {
    hook: clean(r.hook).replace(/^[\s:;,.\-–—]+/, "").replace(/[.!]+$/, ""),
    problem: clean(r.problem),
    steps: (Array.isArray(r.steps) ? r.steps : []).map((x) => clean(x).replace(/^[\s:;,.\-–—]+/, "")).filter(Boolean),
    result: clean(r.result),
    why: clean(r.why),
    caption: clean(r.caption),
  };
  const fit = (s: string, min: number, max: number) => s.length >= min && s.length <= max;
  if (!fit(c.hook, 12, 110)) return { ok: false, why: `hook-length ${c.hook.length}` };
  if (c.hook.toLowerCase().replace(/\W/g, "") === title.toLowerCase().replace(/\W/g, "")) return { ok: false, why: "hook-is-title" };
  for (const k of ["problem", "result", "why"] as const) if (!fit(c[k], 24, 300)) return { ok: false, why: `${k}-length ${c[k].length}` };
  if (!fit(c.caption, 24, 260)) return { ok: false, why: `caption-length ${c.caption.length}` };
  if (c.steps.length < 2 || c.steps.length > 4 || c.steps.some((s) => !fit(s, 6, 160))) return { ok: false, why: `steps ${c.steps.length}` };

  const asks = /^(how|what|why|when|where|which|who|does|do|did|can|could|should|is|are|will|would)\b/i.test(c.hook);
  const cut = (asks && !c.hook.endsWith("?") ? c.hook : undefined) ?? [c.hook, ...c.steps].find((t) => CUT.test(t)) ?? [c.problem, c.result, c.why, c.caption].find((t) => !SENTENCE_END.test(t));
  if (cut) return { ok: false, why: `cut-off "…${cut.slice(-30)}"` };

  const all = [c.hook, c.problem, ...c.steps, c.result, c.why, c.caption];
  const banned = all.find((s) => BANNED.test(s));
  if (banned) return { ok: false, why: `banned "${banned.slice(0, 40)}"` };

  const source = new Set(numbers(`${sourceText} ${title}`));
  const bad = all.flatMap((s) => unsupported(s, source));
  if (bad.length) return { ok: false, why: `numbers-not-in-source ${[...new Set(bad)].join(",")}` };

  // The stat is optional: drop it, not the carousel, when it fails.
  const value = clean(r.stat_value).slice(0, 14);
  const label = clean(r.stat_label);
  const statOk =
    /\d/.test(value) &&
    !/^(19|20)\d\d$/.test(value) &&
    numbers(value).every((n) => source.has(n)) &&
    unsupported(label, source).length === 0 &&
    fit(label, 3, 70) &&
    !BANNED.test(label);
  return { ok: true, carousel: { ...c, steps: c.steps.slice(0, 3), stat: statOk ? { value, label } : null } };
};

// ── source text ───────────────────────────────────────────────────────────
const fetchText = (url: string, accept: string) =>
  fetch(url, { headers: { "user-agent": UA, accept }, redirect: "follow", signal: AbortSignal.timeout(9000) });

/** Readable text of an HTML page: the article (or main) element, without chrome. */
export const pageText = (html: string) => {
  const pick = (tag: string) => {
    const all = [...html.matchAll(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, "gi"))].map((m) => m[0]);
    return all.sort((a, b) => b.length - a.length)[0];
  };
  const body = pick("article") ?? pick("main") ?? /<body[\s\S]*<\/body>/i.exec(html)?.[0] ?? html;
  return decodeEntities(
    body
      .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button|figure|template|iframe)[\s>][\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(p|div|li|h[1-6]|pre|blockquote|tr|section)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
};

const MAX_TEXT = 7000;
const cut = (s: string) => (s.length <= MAX_TEXT ? s : s.slice(0, MAX_TEXT).replace(/\s+\S*$/, ""));

/** The richest text we can get for an item, or null when there is too little to explain. */
export const sourceText = (i: Pick<Item, "id" | "kind" | "url" | "summary">): Effect.Effect<SourceText | null> =>
  Effect.promise(async (): Promise<SourceText | null> => {
    // A stored arXiv summary is the abstract (perhaps cut short); other summaries are feed excerpts.
    const fallback =
      i.kind === "paper"
        ? i.summary.length >= 200 ? { text: i.summary, from: "abstract" as const } : null
        : i.summary.length >= 320 ? { text: i.summary, from: "summary" as const } : null;
    try {
      if (i.kind === "paper") {
        const id = i.id.replace(/^arxiv:/, "");
        const res = await fetchText(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`, "application/atom+xml");
        const abs = res.ok ? text(blocks(await res.text(), "entry")[0] ?? "", "summary").replace(/\s+/g, " ") : "";
        return abs.length >= 200 ? { text: cut(abs), from: "abstract" } : fallback;
      }
      if (/^https:\/\/news\.ycombinator\.com\//.test(i.url) || skipPreview(i.url) || /\.pdf($|\?)/i.test(i.url)) return fallback;
      const res = await fetchText(i.url, "text/html,application/xhtml+xml");
      if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "")) {
        res.body?.cancel().catch(() => {});
        return fallback;
      }
      const body = pageText(await readUntil(res, (chunk) => chunk.length < 0, 1_500_000));
      return body.length >= 700 ? { text: cut(body), from: "article" } : fallback;
    } catch {
      return fallback;
    }
  });

// ── generation ────────────────────────────────────────────────────────────
/** What a model call hands back: the model that answered, its raw output, and why an earlier model was skipped. */
export interface Reply {
  model: string;
  output: unknown;
  note?: string;
}
export type Run<R = never> = (messages: ReturnType<typeof prompt>) => Effect.Effect<Reply, unknown, R>;

/** The reply text, whichever shape the model uses: Workers AI `response`, chat-completion `choices`, or content blocks. */
export const replyBody = (o: unknown): unknown => {
  if (typeof o === "string") return o;
  const r = o as { response?: unknown; choices?: Array<{ message?: { content?: unknown } }>; content?: Array<{ type?: string; text?: string }> } | null;
  if (r?.response !== undefined) return r.response;
  const c = r?.choices?.[0]?.message?.content;
  if (c !== undefined) return c;
  if (Array.isArray(r?.content)) return r.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  return undefined;
};

export type Outcome = { tag: "made"; carousel: Carousel; note?: string } | { tag: "none"; why: string } | { tag: "retry"; why: string };

/** One item in, one outcome out. `run` is the model call, so tests can script it. */
export const makeCarousel = <R>(i: Pick<Item, "id" | "kind" | "title" | "url" | "summary">, run: Run<R>): Effect.Effect<Outcome, never, R> =>
  Effect.gen(function* () {
    if (i.kind === "release") return { tag: "none", why: "release" } as const;
    if (PROMO.test(i.title)) return { tag: "none", why: "promo" } as const;
    const src = yield* sourceText(i);
    if (!src) return { tag: "none", why: "thin-source" } as const;
    // One draft, and one repair if the draft fails a check: the reason goes back with it.
    let messages = prompt(i, src);
    const skipped: string[] = [];
    for (let round = 0; round < 2; round++) {
      const out = yield* run(messages).pipe(Effect.result);
      if (out._tag === "Failure") return { tag: "retry", why: `model ${String((out.failure as { message?: string })?.message ?? out.failure).slice(0, 320)}` } as const;
      const { model, output, note } = out.success;
      if (note) skipped.push(note);
      const tag = model.split("/").pop();
      const res = replyBody(output);
      let parsed: unknown = res;
      if (typeof res === "string") {
        try {
          parsed = JSON.parse(res.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
        } catch {
          return { tag: "none", why: `unparseable from ${tag}` } as const;
        }
      }
      const v = validate(parsed, src.text, i.title);
      if (v.ok) {
        const notes = [...skipped, ...(round ? ["repaired once"] : [])];
        return { tag: "made", carousel: { ...v.carousel, from: src.from, model, at: Date.now() }, ...(notes.length ? { note: notes.join("; ") } : {}) } as const;
      }
      if (round === 1) return { tag: "none", why: `${v.why} after repair (${tag})` } as const;
      messages = [...messages, { role: "assistant", content: typeof res === "string" ? res : JSON.stringify(parsed) }, { role: "user", content: repair(v.why) }];
    }
    return { tag: "none", why: "unreachable" } as const;
  });

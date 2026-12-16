import type { Item, Topic } from "./model.ts";

/**
 * Keyword rules → topics and a relevance score. Cheap, deterministic, and
 * explainable — every score can be traced back to the rules that fired.
 */
const RULES: ReadonlyArray<{ topic: Topic; weight: number; re: RegExp }> = [
  { topic: "harness", weight: 3, re: /\b(harness(es)?|agent loop|scaffold(ing)?|agentic|coding agents?|software agents?|swe[- ]agent|claude code|codex|openhands|aider|cursor|devin)\b/i },
  { topic: "evals", weight: 2.5, re: /\b(evals?|evaluations?|benchmark(ing)?|grader|llm[- ]as[- ]a?[- ]?judge|pass@k|verification|verifier|test[- ]time)\b/i },
  { topic: "context", weight: 2, re: /\b(context (window|engineering|management|length)|long[- ]context|compaction|memory|retrieval|rag|prompt caching)\b/i },
  { topic: "sandbox", weight: 2, re: /\b(sandbox(es|ed|ing)?|container(s)?|firecracker|isolation|permissions?|microvm)\b/i },
  { topic: "multi-agent", weight: 2, re: /\b(multi[- ]agent|subagents?|orchestrat(or|ion)|swarm|parallel agents?)\b/i },
  { topic: "benchmarks", weight: 2, re: /\b(swe[- ]?bench|humaneval|terminal[- ]bench|leaderboard|mbpp|livecodebench)\b/i },
  { topic: "tooling", weight: 1.5, re: /\b(tool[- ]use|function calling|tool calls?|cli|ide|lsp|language server|repl)\b/i },
  { topic: "factory", weight: 3, re: /\b(software factory|factories|autonomous (software|engineering)|ai[- ]native (engineering|teams?)|end[- ]to[- ]end (development|engineering)|code review|pull requests?|ci\/cd)\b/i },
  { topic: "mcp", weight: 2, re: /\b(mcp|model context protocol)\b/i },
  { topic: "security", weight: 2, re: /\b(prompt injection|jailbreak|exfiltrat\w+|supply[- ]chain|security|vulnerab\w+)\b/i },
  { topic: "cost", weight: 1, re: /\b(cost|tokens?|latency|throughput|efficien(t|cy)|budget)\b/i },
];

/** Baseline signal: something about LLMs + software must be present. */
const CORE = /\b(llms?|language models?|agents?|ai|gpt|claude|gemini|coding|code generation|program(ming|s)? synthesis|software engineering)\b/i;

export interface Classification {
  tags: Topic[];
  relevance: number;
}

export const classify = (title: string, summary: string): Classification => {
  const text = `${title} ${title} ${summary}`; // title counts double
  const tags: Topic[] = [];
  let relevance = CORE.test(text) ? 1 : 0;
  for (const r of RULES) {
    if (r.re.test(text)) {
      tags.push(r.topic);
      relevance += r.weight * (r.re.test(title) ? 1.5 : 1);
    }
  }
  return { tags, relevance: Math.round(relevance * 10) / 10 };
};

const KIND_WEIGHT: Record<Item["kind"], number> = { paper: 1.1, release: 0.7, discussion: 1, post: 1.05 };
const HALF_LIFE_H = 96;

/** What a story is worth whatever its age: relevance × engagement × kind. */
export const strength = (item: Pick<Item, "relevance" | "points" | "comments" | "kind">) => {
  const engagement = 1 + Math.log10(1 + (item.points ?? 0) + 2 * (item.comments ?? 0)) / 2;
  return item.relevance * engagement * KIND_WEIGHT[item.kind];
};

/** "Factory score": relevance × engagement × time decay. 0..100-ish. */
export const factoryScore = (item: Pick<Item, "relevance" | "publishedAt" | "points" | "comments" | "kind">, now = Date.now()) => {
  const ageH = Math.max(0, (now - item.publishedAt) / 3.6e6);
  const decay = Math.pow(0.5, ageH / HALF_LIFE_H);
  return Math.round(Math.min(99, strength(item) * (0.25 + 0.75 * decay) * 6));
};

export const isRelevant = (c: Classification) => c.relevance >= 3 && c.tags.length > 0;

/**
 * Does the title alone say it's about AI, agents or code? A thread's body can mention
 * "agentic coding" in passing ("Ask HN: I'm burned out"), and its huge engagement would
 * then carry an off-topic story to the top of the feed.
 */
export const titleOnTopic = (title: string) => CORE.test(title) || RULES.some((r) => r.re.test(title));

/** Rules whose words mean one thing here; "sandbox", "memory" or "CLI" in a title can be about anything. */
const SPECIFIC = new Set<Topic>(["harness", "factory", "multi-agent", "benchmarks", "mcp"]);
/** Other title words that only mean one thing here: model names, context engineering, code benchmarks. */
const UNAMBIGUOUS = /\b(context (engineering|windows?)|opus|sonnet|deepseek|qwen|llama|mistral|copilot|\w*code ?bench)\b/i;

/**
 * The stricter check for a headline: the title itself names AI, agents or code, or uses a
 * word that only means one thing here. "Show HN: Reaction Diffusion Sandbox" passes
 * `titleOnTopic` on "sandbox", which is fine in the feed and wrong in a top five.
 */
export const titleNamesTopic = (title: string) => CORE.test(title) || UNAMBIGUOUS.test(title) || RULES.some((r) => SPECIFIC.has(r.topic) && r.re.test(title));

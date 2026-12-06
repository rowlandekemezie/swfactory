import type { Raw } from "../ingest/sources.ts";

/**
 * Canonical reading so a fresh deploy is never empty. Live ingestion (cron)
 * layers fresh papers, releases, threads and posts on top of these.
 */
const d = (s: string) => Date.parse(s);
const paper = (id: string, title: string, author: string, date: string, summary: string): Raw => ({
  id: `arxiv:${id}`, kind: "paper", title, url: `https://arxiv.org/abs/${id}`, source: "arXiv", author,
  summary, publishedAt: d(date), points: null, comments: null, discussUrl: null, trusted: true,
});

export const SEED: Raw[] = [
  paper("2310.06770", "SWE-bench: Can Language Models Resolve Real-World GitHub Issues?", "Jimenez et al.", "2023-10-10",
    "A benchmark of real GitHub issues paired with the pull requests that resolved them, graded by running the repository's own tests. It turned 'can an LLM write code' into 'can an agent land a patch in a real codebase' and became the reference benchmark for coding agents and their harnesses."),
  paper("2405.15793", "SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering", "Yang et al.", "2024-05-06",
    "Introduces the agent-computer interface (ACI): purpose-built commands for viewing, searching and editing files, with concise feedback designed for a model rather than a human. A foundational argument that harness design, not just model quality, drives agent performance."),
  paper("2407.01489", "Agentless: Demystifying LLM-based Software Engineering Agents", "Xia et al.", "2024-07-01",
    "A deliberately simple localize → repair → validate pipeline with no autonomous agent loop. A useful baseline and a reminder that a well-designed fixed workflow can rival open-ended agents on issue resolution."),
  paper("2407.16741", "OpenHands: An Open Platform for AI Software Developers as Generalist Agents", "Wang et al.", "2024-07-23",
    "An open platform (formerly OpenDevin) for agents that write code, run commands and browse, with sandboxed runtimes, an event-stream architecture and built-in evaluation harnesses."),
  paper("2210.03629", "ReAct: Synergizing Reasoning and Acting in Language Models", "Yao et al.", "2022-10-06",
    "Interleaves reasoning traces with actions and observations. The ancestor of nearly every modern agent loop: think, call a tool, read the result, repeat."),
  paper("2303.11366", "Reflexion: Language Agents with Verbal Reinforcement Learning", "Shinn et al.", "2023-03-20",
    "Agents reflect on failed attempts in natural language and carry those reflections into the next try. An early, influential pattern for using feedback signals — like failing tests — inside the harness."),
  paper("2402.01030", "Executable Code Actions Elicit Better LLM Agents", "Wang et al.", "2024-02-01",
    "CodeAct: instead of JSON tool calls, the agent acts by writing executable code, gaining control flow and composition for free. A key data point in the 'what should the action space look like' debate."),
  paper("2404.05427", "AutoCodeRover: Autonomous Program Improvement", "Zhang et al.", "2024-04-08",
    "Combines LLMs with program-structure-aware code search (classes, methods, AST) to localize and fix issues, showing how much better tools for navigating a repository help."),
  paper("2307.03172", "Lost in the Middle: How Language Models Use Long Contexts", "Liu et al.", "2023-07-06",
    "Models use information at the start and end of long contexts better than information in the middle. Essential reading for context engineering: more context is not free, and placement matters."),
  paper("2308.00352", "MetaGPT: Meta Programming for A Multi-Agent Collaborative Framework", "Hong et al.", "2023-08-01",
    "Encodes standard operating procedures into a team of role-playing agents (PM, architect, engineer) that exchange structured artifacts — an early 'software company as a pipeline' experiment."),
  paper("2307.07924", "ChatDev: Communicative Agents for Software Development", "Qian et al.", "2023-07-16",
    "A virtual software company of chatting agents moving through design, coding, testing and documentation phases. Useful for thinking about stations, hand-offs and where defects enter a software factory."),
  paper("2107.03374", "Evaluating Large Language Models Trained on Code", "Chen et al.", "2021-07-07",
    "The Codex paper. Introduced HumanEval and the unbiased pass@k estimator that most code-generation evaluations still use."),
  paper("2302.04761", "Toolformer: Language Models Can Teach Themselves to Use Tools", "Schick et al.", "2023-02-09",
    "Self-supervised learning of when and how to call APIs. Historical context for why tool use became a first-class capability rather than a prompt trick."),
  paper("2305.16291", "Voyager: An Open-Ended Embodied Agent with Large Language Models", "Wang et al.", "2023-05-25",
    "An agent that accumulates a library of executable skills (code) over time. A clean illustration of an agent improving its own toolbox — a recurring idea in software factories."),
  {
    id: "post:anthropic-building-effective-agents", kind: "post", title: "Building effective agents",
    url: "https://www.anthropic.com/research/building-effective-agents", source: "Anthropic", author: null,
    summary: "Distinguishes workflows (predefined code paths) from agents (models directing their own process), catalogs composable patterns — prompt chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer — and argues for starting simple and investing in the agent-computer interface.",
    publishedAt: d("2024-12-19"), points: null, comments: null, discussUrl: null, trusted: true,
  },
  {
    id: "post:mcp-intro", kind: "post", title: "Model Context Protocol — specification and docs",
    url: "https://modelcontextprotocol.io", source: "modelcontextprotocol.io", author: null,
    summary: "An open protocol for connecting models and agents to tools, resources and prompts through a common client/server interface — the plumbing layer many harnesses use to plug in capabilities.",
    publishedAt: d("2024-11-25"), points: null, comments: null, discussUrl: null, trusted: true,
  },
];

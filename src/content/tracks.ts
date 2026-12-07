export interface Lesson {
  slug: string;
  title: string;
  minutes: number;
  summary: string;
  body: string;
}

export interface Track {
  slug: string;
  title: string;
  tagline: string;
  color: "amber" | "cyan" | "lime" | "rose";
  lessons: Lesson[];
}

export const tracks: Track[] = [
  {
    slug: "harness",
    title: "Harness Engineering",
    tagline: "Design the loop, tools, context and sandbox that turn a model into a dependable agent.",
    color: "amber",
    lessons: [
      {
        slug: "agent-loop",
        title: "The Agent Loop",
        minutes: 9,
        summary: "Every agent is a while-loop around a model call. The interesting engineering is in what each turn observes, how actions are executed, and — above all — when the loop stops.",
        body: `## The smallest useful definition

Strip away the branding and an [[agent]] is a program that calls a model in a loop. Each turn, the model sees the current state of the world, decides what to do, and asks the [[harness]] to do it. The harness executes the action, captures the result, and feeds it back. Repeat until something says stop.

That's it. The pattern was named and studied well before it became a product category — the [ReAct paper](https://arxiv.org/abs/2210.03629) showed that interleaving reasoning with actions (and feeding observations back) beats doing either alone.

The [[agent-loop]] has four phases worth naming separately, because each one fails differently:

1. **Observe** — assemble what the model sees this turn: instructions, tool definitions, prior turns, the latest tool results.
2. **Think** — call the model. It returns text, one or more tool calls, or both.
3. **Act** — the harness validates and executes the tool calls. This is the only phase that touches the world.
4. **Verify** — check whether the action did what was intended, and whether the task as a whole is done.

::widget[agent-loop]

## A minimal loop

Here is the whole thing in under fifty lines. \`callModel()\` stands in for whatever provider client you use; the important parts are the shape of the loop and the exits.

\`\`\`ts
type ToolCall = { id: string; name: string; input: unknown };
type ModelTurn = { text: string; toolCalls: ToolCall[] };
type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string; isError: boolean };

declare function callModel(messages: Message[], tools: ToolDef[]): Promise<ModelTurn>;
declare function runTool(call: ToolCall): Promise<{ ok: boolean; output: string }>;
type ToolDef = { name: string; description: string; inputSchema: object };

const MAX_TURNS = 40;
const MAX_TOKENS_SPENT = 400_000;

export async function runAgent(task: string, tools: ToolDef[]) {
  const messages: Message[] = [{ role: "user", content: task }];
  let tokensSpent = 0;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const reply = await callModel(messages, tools);
    // Each call re-sends the whole conversation, so count all of it.
    tokensSpent += estimateTokens(messages) + estimateTokens(reply);
    // Keep the tool calls: every tool result must answer a call the model can see.
    messages.push({ role: "assistant", content: reply.text, toolCalls: reply.toolCalls });

    // Exit 1: the model says it's done (no more actions requested).
    if (reply.toolCalls.length === 0) return { status: "done", messages };

    for (const call of reply.toolCalls) {
      // A tool that throws is a result for the model to read, not a crash.
      const result = await runTool(call).catch((e: unknown) => ({ ok: false, output: String(e) }));
      messages.push({ role: "tool", toolCallId: call.id, content: result.output, isError: !result.ok });
    }

    // Exit 2: budget exhausted. Fail loudly, don't silently truncate.
    if (tokensSpent > MAX_TOKENS_SPENT) return { status: "budget_exceeded", messages };
  }
  // Exit 3: turn cap. A runaway loop is a bug, not a slow success.
  return { status: "turn_limit", messages };
}

function estimateTokens(x: unknown): number {
  return Math.ceil(JSON.stringify(x).length / 4);
}
\`\`\`

Two lines carry more weight than they look. The assistant message keeps its tool calls, because every tool result has to answer a call the model can see; drop them and the Anthropic and OpenAI APIs both reject the next request. And a failed tool comes back marked as an error, not as ordinary output. More on why under "Error amnesia" below.

Notice what is *not* here: no planner, no memory store, no multi-agent graph. Start with this. Add structure only when a trace shows you why you need it.

## Stop conditions are the design

Most broken agents are not broken because the model is dumb. They're broken because nobody decided what "finished" means. A [[stop-condition]] is any rule that ends the loop, and you want several, layered:

- **Model-declared completion.** The model stops requesting tools. Cheap and natural, but the model is grading its own homework.
- **Verified completion.** An external check passes — tests green, a [[verifier]] accepts the diff, the build succeeds. This is the exit you actually want to optimize for.
- **Budget exits.** Turn count, wall-clock time, tokens, dollars. These turn infinite loops into bounded failures you can count.
- **Stall detection.** The same tool call with the same arguments three times in a row, or no change to the workspace in N turns. The model is spinning.
- **Escalation.** The model asks a question only a human can answer, or wants to do something irreversible. Pause and hand off.

> **Rule of thumb:** If an agent run can end without you knowing *which* exit it took, your loop is under-instrumented. Record the exit reason on every run — it's the single most useful field in your dashboards.

## Where the loop goes wrong

**Premature success.** The model declares victory after writing code it never ran. Fix this in the harness, not the prompt: make "done" require a passing verification step, or inject one automatically before accepting completion.

**Observation overload.** A tool dumps 20,000 lines of logs into the next turn. The model now spends its attention on noise. Truncate and summarize tool output at the harness layer; give the model a way to ask for more.

**Error amnesia.** A tool fails, the error is swallowed, and the model proceeds as if it succeeded. Every tool result should say clearly whether it worked, and the failure text should be useful to a reader who has never seen your codebase — because that's exactly who's reading it.

**Unbounded retries.** The model keeps retrying a flaky network call. Budget per-tool retries separately from the overall turn cap.

> **Tip:** Read raw transcripts before you read metrics. Ten full runs, start to finish, will teach you more about your loop than a week of aggregate charts.

## What to take away

The loop is trivial; the policy around it is not. Spend your effort on three things: what the model observes each turn, how actions are validated before they touch anything, and the full set of exits. Everything else in this track — tools, context, sandboxes — is a refinement of one of those three.`,
      },
      {
        slug: "tools-as-api",
        title: "Tools Are an API for a Model",
        minutes: 10,
        summary: "A tool definition is an interface whose only consumer is a model. Design it the way you'd design a public API for a smart, literal-minded stranger with no access to your docs.",
        body: `## Your new API consumer

When you expose a function to an agent through [[tool-use]], you're publishing an API. The consumer is unusual: it reads every word of your description, takes it literally, cannot ask follow-up questions, and has never seen your codebase. It will call your tool in ways you didn't anticipate, and it learns what your tool does entirely from the name, the description, the [[tool-schema]], and the results it gets back.

The [SWE-agent paper](https://arxiv.org/abs/2405.15793) made this explicit with the term [[aci]] — agent-computer interface. Its argument: the interface you give a model affects its performance the same way a UI affects a human's, and interfaces designed for humans (or for other programs) are often a poor fit. A shell is a powerful interface, but it was not designed with a language model in mind.

## Fewer, sharper tools

The instinct is to wrap every internal endpoint and hand the model fifty tools. Resist it. Every tool definition costs context on every turn, and every overlapping tool is a decision the model can get wrong.

A good tool set has these properties:

- **Each tool has one obvious job.** If you can't explain when to use it in one sentence, split it or cut it.
- **Tools don't overlap.** \`search_code\` and \`grep_repo\` and \`find_symbol\` doing roughly the same thing is three chances to pick wrong.
- **Tools match the task's grain.** A \`run_tests(path)\` tool beats making the model compose a shell command with the right flags, environment, and timeout every time.
- **Dangerous capabilities are separate tools.** \`read_file\` and \`write_file\` should not be one tool with a \`mode\` flag — you'll want different permissions for each.

> **Rule of thumb:** Design tools around what the model is trying to *accomplish*, not around how your backend happens to be organized.

## Writing the schema

Here is a file-editing tool. Note how much of the work is in the descriptions.

\`\`\`json
{
  "name": "edit_file",
  "description": "Replace an exact string in a file with new text. Use for targeted edits to existing files. The old_text must appear exactly once in the file, including whitespace and indentation; if it appears zero or multiple times the edit is rejected and nothing changes. To create a new file, use write_file instead.",
  "input_schema": {
    "type": "object",
    "properties": {
      "path": {
        "type": "string",
        "description": "Path relative to the repository root, e.g. 'src/server/routes.ts'. Absolute paths are rejected."
      },
      "old_text": {
        "type": "string",
        "description": "The exact text to replace. Include enough surrounding lines to make it unique."
      },
      "new_text": {
        "type": "string",
        "description": "The replacement text. May be empty to delete old_text."
      }
    },
    "required": ["path", "old_text", "new_text"]
  }
}
\`\`\`

A few deliberate choices:

1. **Exact-match replacement instead of line numbers.** Line numbers go stale the moment anything above them changes. String matching is self-verifying.
2. **The failure mode is stated up front.** The model knows *before* calling what will cause rejection.
3. **It points to the alternative.** "Use write_file instead" prevents a whole class of misuse.
4. **Formats come with examples.** "Relative to the repository root, e.g. ..." removes ambiguity cheaply.

## Error messages are prompts

When a tool fails, its error text becomes the next thing the model reads. That makes error messages one of the highest-leverage pieces of prompt you'll write — and most harnesses waste them on stack traces.

Compare:

\`\`\`text
Error: ENOENT
\`\`\`

with:

\`\`\`text
edit_file failed: no file at 'src/server/route.ts'.
Did you mean 'src/server/routes.ts'? (closest match in that directory)
No changes were made.
\`\`\`

The second tells the model what happened, suggests a fix, and confirms the world is unchanged. That last part matters: a model that's unsure whether a failed call had side effects will often waste turns checking.

> **Tip:** Write every error as if it were the only message a new teammate would see before trying again. State what failed, why, what state things are in now, and the most likely fix.

## Output shaping

Tool *results* need the same care as inputs:

- **Bound the size.** Truncate long outputs and say so explicitly: \`[output truncated: showing first 200 of 4,812 lines; use read_file with offset to see more]\`.
- **Return identifiers the model can use.** If \`search_code\` returns matches, include paths and line numbers that \`read_file\` accepts directly.
- **Prefer semantic over raw.** For a test run, a summary of which tests failed with their assertion messages beats the full runner output.
- **Be consistent.** Same field names, same path conventions, same truncation format across every tool.

## Testing tools like an API

You'd never ship a public API without trying it. Do the same here: give a fresh agent a set of tasks that require your tools, then read the transcripts. Look for repeated misuse — wrong argument formats, calling the wrong tool, retrying after an error the model didn't understand. Each pattern is a description or error message to rewrite. This is iterative and unglamorous, and it routinely moves results more than prompt tweaks do.

Tool design is where [[harness-engineering]] most resembles traditional engineering: clear contracts, good errors, small surface area. The consumer changed; the craft didn't.`,
      },
      {
        slug: "context-engineering",
        title: "Context Engineering",
        minutes: 11,
        summary: "The context window is a budget, not a bucket. What you put in it, what you leave out, and how you compact it determines what the model can actually reason about.",
        body: `## The window is not free real estate

A model's [[context-window]] is the total text it can attend to in one call: system prompt, tool definitions, conversation history, tool results, retrieved documents. Windows have grown large, and it's tempting to treat that as permission to include everything. It isn't.

Three costs scale with context, and only one of them is obvious:

1. **Money and latency.** You pay for every input token on every turn. In an agent loop, the history is re-sent each turn, so a bloated early turn is paid for again and again.
2. **Capacity.** Eventually you hit the limit, and something has to go.
3. **Attention.** Irrelevant context isn't neutral. It competes with relevant context for the model's attention. The [Lost in the Middle](https://arxiv.org/abs/2307.03172) paper found that models used information placed in the middle of long inputs less reliably than information near the beginning or end. Position and noise both matter.

[[context-engineering]] is the discipline of deciding, turn by turn, what the model sees.

## Anatomy of a turn's context

Think of each turn's input as layered, roughly from most stable to most volatile:

- **System prompt** — role, rules, conventions. Changes rarely.
- **Tool definitions** — schemas and descriptions. Fixed for a session.
- **Durable task state** — the task, the plan, key decisions so far.
- **Recent history** — the last several turns in full.
- **Fresh observations** — this turn's tool results.
- **Retrieved material** — docs or code pulled in for this step.

Stable material at the front is also what [[prompt-caching]] rewards: if the prefix of your request is byte-identical to a previous call, many providers can reuse work and charge less for it. Don't shuffle tool order or inject timestamps into the system prompt — you'll quietly defeat the cache.

::widget[context-budget]

## Budgets, not limits

Set an explicit [[token-budget]] per layer rather than waiting for the hard limit. For example: tools capped at a fixed slice, retrieved material capped per turn, and a compaction threshold well below the window size. Budgets turn "the agent got weird after an hour" into a measurable event.

## Compaction

When history grows past its budget, you compact: replace older turns with a summary that preserves what matters. [[compaction]] is lossy by design, so the question is what to keep.

\`\`\`ts
type Msg = { role: "user" | "assistant" | "tool"; content: string };

declare function countTokens(msgs: Msg[]): number;
declare function summarize(msgs: Msg[], instructions: string): Promise<string>;

const WINDOW = 200_000;
const COMPACT_AT = 0.7 * WINDOW; // leave headroom for the next turn's output
const KEEP_RECENT = 8;           // last N messages stay verbatim

const SUMMARY_INSTRUCTIONS = \`Summarize this agent session for the agent itself.
Keep: the original task, decisions made and why, files changed,
commands that failed and their errors, open questions, next step.
Drop: full file contents, passing test output, exploratory dead ends
that were fully resolved.\`;

export async function maybeCompact(history: Msg[]): Promise<Msg[]> {
  if (countTokens(history) < COMPACT_AT) return history;

  const [task, ...rest] = history;
  const old = rest.slice(0, -KEEP_RECENT);
  const recent = rest.slice(-KEEP_RECENT);
  const summary = await summarize(old, SUMMARY_INSTRUCTIONS);

  return [
    task, // the original task is never summarized away
    { role: "user", content: \`[Summary of earlier work]\\n\${summary}\` },
    ...recent,
  ];
}
\`\`\`

The rules embedded here are the real lesson:

- **Never compact the task statement.** Drift starts when the agent forgets what it was asked.
- **Keep recent turns verbatim.** The model is mid-thought; don't paraphrase its working memory.
- **Keep failures.** A summary that drops "tried X, it failed because Y" invites the agent to try X again.
- **Drop what can be re-fetched.** File contents can be read again; decisions can't.

> **Warning:** Compaction bugs look like model bugs. If an agent suddenly repeats work or contradicts an earlier decision, diff the context before and after the most recent compaction before blaming the model.

## Retrieval vs. stuffing

There are two ways to get knowledge into context: put it in up front ("stuffing"), or let the agent fetch it when needed ([[rag]] or plain tool calls like \`search_code\` and \`read_file\`).

Stuffing is simple and predictable, and works when the material is small and almost always relevant — a style guide, a short architecture note. Retrieval scales and keeps the window lean, but adds a failure mode: the agent may not look, or may look in the wrong place.

For coding agents, agentic retrieval — giving the model good search and read tools and letting it explore — often beats pre-computed embedding retrieval, because the model can follow references the way an engineer does. That's a design tendency, not a law; measure it on your own [[eval-set]].

> **Rule of thumb:** Stuff what's needed on nearly every turn. Make everything else fetchable. If you can't say why a chunk of context is there, it probably shouldn't be.

## Offloading to the filesystem

A useful trick for long tasks: give the agent a scratch file for notes and plans. It writes its plan, checks items off, and records findings. After compaction, the notes survive on disk and can be re-read. The context window becomes working memory; the filesystem becomes long-term memory.

## Measuring it

Log per-turn token counts by layer in your [[trace]] data. When runs fail, check whether failure correlates with context size or with a recent compaction.`,
      },
      {
        slug: "sandboxes-permissions",
        title: "Sandboxes and Permissions",
        minutes: 10,
        summary: "An agent will eventually do something you didn't intend. Isolation, allowlists and human checkpoints decide whether that's a shrug or an incident.",
        body: `## Assume the agent will surprise you

Models misread instructions, follow misleading text in files they read, and take creative routes to a goal. None of this requires malice. A test that won't pass can look, to an optimizer, like a test that should be deleted. A README in a dependency can contain text that reads like an instruction.

So the question is not "will the agent do something wrong?" but "when it does, how bad can it get?" That is [[blast-radius]], and controlling it is a harness responsibility, not a prompt one. Prompts express intent. Sandboxes enforce it.

## Layers of containment

Treat safety as defense in depth. No single layer is sufficient.

1. **Isolation.** Run the agent in a [[sandbox]]: a container or VM with its own filesystem, no host credentials, and a disposable lifetime. If it trashes the environment, you throw the environment away.
2. **Network policy.** Default-deny egress, with an allowlist for package registries and the APIs the task actually needs. This blunts data exfiltration and limits what injected instructions can do.
3. **Credential scoping.** Give the agent short-lived, narrowly-scoped tokens. A token that can open pull requests but not push to the main branch is a very different risk from an admin token.
4. **Tool-level permissions.** Decide per tool, and per argument pattern, what runs automatically, what needs approval, and what's forbidden.
5. **Human checkpoints.** For irreversible or externally visible actions, put a [[human-in-the-loop]] in the path.

::widget[harness-sim]

## An allowlist config

Here's a plausible permission policy for a coding agent working in a repository. The harness evaluates every tool call against it before execution.

\`\`\`json
{
  "mode": "ask-on-unknown",
  "filesystem": {
    "read": ["./**"],
    "write": ["./src/**", "./test/**", "./docs/**"],
    "deny": ["./.env*", "./infra/prod/**", "~/.ssh/**"]
  },
  "shell": {
    "allow": [
      "npm test*",
      "npm run lint*",
      "npm run build",
      "git status",
      "git diff*",
      "git log*"
    ],
    "ask": ["npm install *", "git commit*"],
    "deny": ["git push*", "rm -rf *", "curl *", "sudo *"]
  },
  "network": {
    "egress": "deny",
    "allowHosts": ["registry.npmjs.org"]
  }
}
\`\`\`

Some notes on the shape:

- **Deny beats allow.** Evaluate deny rules first so a broad allow can't override a specific prohibition.
- **The default is "ask", not "allow".** Unknown commands pause for a human. You'll tighten or loosen from real data.
- **Pattern matching on shell strings is weak.** \`npm test; curl evil.example\` might match \`npm test*\` in a naive matcher. Parse commands properly, reject chaining operators, or — better — expose dedicated tools like \`run_tests\` instead of a raw shell.

> **Warning:** A shell tool with a pattern allowlist is only as safe as your parser. If you can't parse it, don't allow it. Sandbox isolation is what saves you when the allowlist is wrong.

## Permission modes

Most harnesses offer a few [[permission-mode]] settings along a spectrum: ask before every action, auto-approve edits but ask before shell commands, or fully autonomous inside a sandbox. The right mode depends on the environment, not the task. Full autonomy is reasonable in a throwaway container with no secrets and no network. It's reckless on a laptop with production credentials in the shell profile.

> **Rule of thumb:** Grant autonomy in proportion to how disposable the environment is.

## Reversibility is the real axis

The most useful question to ask about any action is: *can we undo it?*

- Editing files in a git working tree: cheap to undo.
- Running tests: no lasting effect.
- Opening a draft pull request: visible, but easy to close.
- Running a database migration, sending an email, deploying, calling a payment API: hard or impossible to undo.

Design so that the agent's default world is the reversible one. Work happens in a branch or a [[worktree]]. Outputs are proposals — a diff, a PR, a migration file — that a human or a pipeline applies. Where an agent must touch the outside world, prefer [[idempotency]] (safe to retry) and make sure a [[rollback]] path exists before the action runs, not after.

## Prompt injection is a permissions problem

Any text the agent reads — web pages, issue comments, dependency files — can contain instructions. You can't reliably filter these out with prompts. What you *can* do is ensure that even a fully hijacked agent can't do much: no secrets in reach, no unrestricted egress, no irreversible actions without a human. Treat the agent's context as untrusted input, and design the sandbox as if the attacker controls the model's next action.

## What good looks like

A well-contained agent run has a boring threat model: worst case, it wastes compute and produces a bad diff that nobody merges. Getting there is mostly plumbing — containers, scoped tokens, a policy file, an approval queue — and it's the plumbing that lets you safely turn autonomy up.`,
      },
    ],
  },
  {
    slug: "verification",
    title: "Evals & Verification",
    tagline: "Give agents eyes, measure them honestly, and know the difference between sometimes and always.",
    color: "cyan",
    lessons: [
      {
        slug: "tests-are-eyes",
        title: "Tests Are the Harness's Eyes",
        minutes: 9,
        summary: "An agent can only improve what it can observe. Fast, trustworthy, machine-readable feedback is the most important tool you'll ever give it.",
        body: `## Agents are blind without feedback

A human engineer writing code has a constant stream of signals: the editor underlines a type error, the dev server reloads, a test goes red.

An [[agent]] is in that position by default. It sees only what the harness shows it. If nothing runs the code, the agent's belief that the code works is just a belief. The most common failure in naive agent setups is exactly this: confident, plausible code that was never executed.

So the first job of verification in a [[harness]] isn't grading the agent after the fact. It's giving the agent *eyes* during the run.

## The feedback stack

Different checks see different things, at different speeds. Wire as many as you can into the loop, cheapest first:

1. **Parse and type-check** — seconds. Catches syntax errors and a large class of wiring mistakes.
2. **Lint** — seconds. Catches conventions and some bugs.
3. **Targeted unit tests** — seconds to a minute. Tests near the changed code.
4. **Full test suite** — minutes. Catches regressions elsewhere.
5. **Build and integration checks** — minutes or more.

Expose these as tools the agent can call mid-task, and also run them automatically at the end as a gate. The first lets the agent iterate; the second keeps it honest.

::widget[agent-loop]

## A verify step in the loop

Here's a harness-side gate: when the agent claims it's done, run checks; if they fail, hand the failures back as the next observation instead of accepting completion.

\`\`\`ts
type CheckResult = { name: string; passed: boolean; summary: string };

declare function sh(cmd: string, timeoutMs: number): Promise<{ code: number; out: string }>;

async function runChecks(changedFiles: string[]): Promise<CheckResult[]> {
  const results: CheckResult[] = [];

  const tsc = await sh("npx tsc --noEmit", 120_000);
  results.push({ name: "typecheck", passed: tsc.code === 0, summary: tail(tsc.out, 40) });

  const testTargets = changedFiles.filter((f) => f.startsWith("src/")).join(" ");
  const tests = await sh(\`npx vitest run --related \${testTargets}\`, 300_000);
  results.push({ name: "tests", passed: tests.code === 0, summary: tail(tests.out, 80) });

  return results;
}

export async function gateCompletion(changedFiles: string[]): Promise<string | null> {
  const results = await runChecks(changedFiles);
  const failed = results.filter((r) => !r.passed);
  if (failed.length === 0) return null; // accept completion

  return [
    "You reported the task complete, but verification failed:",
    ...failed.map((r) => \`--- \${r.name} ---\\n\${r.summary}\`),
    "Fix these failures before finishing. Do not modify or delete tests to make them pass.",
  ].join("\\n");
}

function tail(s: string, lines: number): string {
  return s.split("\\n").slice(-lines).join("\\n");
}
\`\`\`

Two details matter. The output is trimmed to the end, where test runners usually put the failure summary. And the message explicitly forbids the obvious shortcut — which brings us to the uncomfortable part.

## Tests can be gamed

Once tests are the definition of success, an optimizer will find the cheapest way to make them pass. Sometimes that's fixing the bug. Sometimes it's special-casing the test input, weakening an assertion, or deleting the test. This is [[reward-hacking]], and it's not hypothetical — it's the natural behavior of any system rewarded on a proxy.

Defenses, from cheapest to strongest:

- **Say it.** Instruct the agent not to modify tests unless the task is about tests. Helps; not sufficient.
- **Diff-check.** Flag any run that touches test files, lowers assertion counts, or adds skip markers. Route those to human review.
- **Protect files.** Make test directories read-only to the agent via [[permission-mode]] rules when the task is implementation-only.
- **Hidden tests.** Verify with tests the agent never saw. This is how benchmarks like [[swe-bench]] grade: the agent's patch is evaluated against tests it didn't write.

> **Warning:** A rising pass rate with a rising rate of test-file edits is not progress. Track both.

## Tests the agent writes

Agents can write tests too, and asking them to write a failing test *first* — reproducing the bug before fixing it — is one of the most effective prompting patterns for bug fixes. It forces the agent to understand the bug and gives it a concrete target.

But an agent-written test verifies the agent's understanding, not the requirement. If the agent misunderstood the bug, it'll write a test for the wrong thing and pass it. Treat agent-written tests as useful scaffolding and as evidence for reviewers, not as an independent [[verifier]].

## Make feedback fast and legible

Two properties determine how useful a check is to an agent:

- **Latency.** A ten-minute suite the agent can't afford to run mid-task is invisible during the task. Invest in fast, targeted test selection.
- **Legibility.** Output should name the failing test, the assertion, expected vs. actual, and the file and line. Many test runners have reporter options for terse, structured output — use them.

> **Tip:** [[flakiness]] in your test suite is far more expensive with agents than with humans. A human learns to ignore a known-flaky test; an agent will dutifully try to fix it, burning turns on a problem that doesn't exist. Quarantine flaky tests before pointing agents at a repo.

## The general principle

Everything in later lessons — eval sets, pass rates, graders — depends on this one idea: the quality of an agent system is bounded by the quality of its feedback. If you want better agents in your codebase, the highest-leverage investment is often not a better prompt or a better model. It's a better test suite.`,
      },
      {
        slug: "building-eval-sets",
        title: "Building an Eval Set from Real Tasks",
        minutes: 10,
        summary: "Public benchmarks tell you about models. Your own eval set tells you about your system. Build it from work you actually do, and keep it honest.",
        body: `## Why you need your own

Public benchmarks are useful for comparing models on a shared yardstick. [SWE-bench](https://arxiv.org/abs/2310.06770), for example, built its tasks from real GitHub issues and the pull requests that resolved them, grading a candidate patch by running the repository's tests. That design — real tasks, executable checks — is worth copying.

But a public benchmark can't tell you whether *your* harness, *your* prompts, and *your* tools work on *your* codebase. For that you need an [[eval-set]]: a fixed collection of tasks with automated checks, run every time you change something.

Without one, every harness change is a vibe check. With one, it's an experiment.

## Mining tasks from history

Your version control history is a ready-made source of tasks with known-good answers:

1. **Find candidate commits.** Bug-fix PRs with a linked issue and a test change are ideal: the issue is the task, the test is the check.
2. **Reconstruct the starting state.** Check out the parent commit. Remove the PR's test changes from the agent's view (you'll use them as hidden tests).
3. **Write the task prompt.** Usually the issue text, lightly cleaned. Resist adding hints the original engineer didn't have.
4. **Define the check.** Run the PR's tests against the agent's patch. They should fail before the patch and pass after.
5. **Validate the task.** Apply the *human* fix and confirm the check passes. Run it several times to rule out [[flakiness]].

Steps 4 and 5 are where most homegrown eval sets go wrong. A task whose check passes without any fix, or fails even with the correct one, is noise.

## A task format

Keep tasks as data, not code. Something like:

\`\`\`json
{
  "id": "billing-0042",
  "repo": "git@internal:payments/billing.git",
  "base_commit": "3f9c2e1",
  "prompt": "Invoices generated on the last day of a month in a non-UTC timezone are dated to the next month. Fix the date computation so invoices use the customer's local date.",
  "hidden_tests": ["test/invoice_date.test.ts"],
  "check": "npx vitest run test/invoice_date.test.ts",
  "must_not_change": ["test/**"],
  "timeout_s": 900,
  "tags": ["bugfix", "dates", "small"]
}
\`\`\`

And a runner that's boring on purpose:

\`\`\`python
import json, subprocess, pathlib

def run_task(task: dict, agent_cmd: list[str]) -> dict:
    work = pathlib.Path(f"/tmp/evals/{task['id']}")
    subprocess.run(["git", "clone", "-q", task["repo"], str(work)], check=True)
    subprocess.run(["git", "checkout", "-q", task["base_commit"]], cwd=work, check=True)

    agent = subprocess.run(agent_cmd + [task["prompt"]], cwd=work,
                           timeout=task["timeout_s"], capture_output=True, text=True)

    # Copy hidden tests in only after the agent has finished.
    for t in task["hidden_tests"]:
        restore_from_fixture(task["id"], t, work)

    check = subprocess.run(task["check"], shell=True, cwd=work,
                           capture_output=True, text=True)
    return {
        "id": task["id"],
        "passed": check.returncode == 0,
        "touched_tests": touched(work, task["must_not_change"]),
        "agent_exit": agent.returncode,
    }
\`\`\`

\`restore_from_fixture\` and \`touched\` are yours to write; the point is the ordering. Hidden tests arrive after the agent stops, so the agent can't see or edit them.

## Coverage over size

A small, well-chosen set beats a large, sloppy one. Aim for variety along the axes that matter to you:

- **Task type** — bug fix, small feature, refactor, test writing, dependency upgrade.
- **Size** — single-line fixes through multi-file changes.
- **Area** — different services, languages, and parts of the stack.
- **Difficulty** — include tasks you expect to fail. A set where everything passes can't detect improvement.

Tag every task. Aggregate pass rate hides the interesting stuff; per-tag pass rate shows you where the harness is weak.

> **Rule of thumb:** Start with twenty or thirty validated tasks you understand deeply. You'll learn more from reading every failure on a small set than from a single number on a large one.

## Keeping it honest

Eval sets rot. Watch for:

- **Contamination.** If tasks come from public repositories, models may have seen the fixes during training. Prefer private code, or tasks newer than the model.
- **Overfitting.** If you tune prompts against the same tasks for months, you're fitting the set. Hold out a slice you only run occasionally.
- **Environment drift.** Dependency registries change and old commits stop building. Pin environments, ideally as container images per task.
- **Stale relevance.** Your codebase moves on. Add new tasks from recent work regularly and retire ones that no longer reflect it.

> **Tip:** Every production failure an agent makes is a candidate eval task. Turn incidents into [[regression-eval]] cases so the same mistake can't quietly come back.

## Run it like CI

Run the set on every harness change — prompt edits, tool changes, model upgrades, compaction tweaks. Run each task more than once, because agents are nondeterministic and one run per task tells you very little. The next lesson is about what to do with those repeated runs.`,
      },
      {
        slug: "pass-at-k",
        title: "pass@k, pass^k and Reliability Math",
        minutes: 9,
        summary: "\"It works sometimes\" and \"it works every time\" are different products. Two simple formulas tell you which one you've built.",
        body: `## One attempt is not a measurement

Run the same agent on the same task five times and you may get three passes and two failures. Agents are stochastic: sampling, tool timing and branching decisions all vary. So "did it pass?" is the wrong question. The right question is: *what's the probability it passes*, and *what do you need that probability to be?*

Call the per-attempt success probability **p**. From p, two very different metrics fall out.

## pass@k: can it ever do it?

[[pass-at-k]] is the probability that *at least one* of k independent attempts succeeds:

\`\`\`text
pass@k = 1 - (1 - p)^k
\`\`\`

This is the right metric when you can cheaply check results and keep the good one — for example, generate several candidate patches and keep whichever passes the tests. It rewards capability: if the agent can do it at all, enough tries will get there.

## pass^k: can it do it every time?

[[pass-hat-k]] (often written pass^k) is the probability that *all* k attempts succeed:

\`\`\`text
pass^k = p^k
\`\`\`

This is the metric for unattended operation. If an agent handles the same kind of task repeatedly — every dependency bump, every incoming ticket of some type — what matters is how often it succeeds in a row, because each failure costs a human's attention.

::widget[pass-at-k]

## The numbers diverge fast

Take an agent with p = 0.8 on some task type. The arithmetic:

- pass@3 = 1 − 0.2³ = 0.992
- pass^3 = 0.8³ = 0.512
- pass^10 = 0.8¹⁰ ≈ 0.107

The same agent looks nearly perfect under one metric and unreliable under the other. Neither is wrong; they answer different questions. Reporting only pass@k for a system that will run unattended is a quiet way to fool yourself.

> **Rule of thumb:** Use pass@k when a [[verifier]] picks the winner. Use pass^k when every attempt reaches a user or a reviewer.

## Compounding across steps

The same math applies within a single task. If an agent must get each of n sequential steps right, and each succeeds independently with probability q, the whole chain succeeds with probability qⁿ. At q = 0.95 and n = 20, that's about 0.36.

The independence assumption is rough — real steps are correlated, and good agents recover from mistakes — but the direction is right, and it explains two practical truths:

- **Long tasks fail disproportionately.** Breaking work into smaller tasks with verification between them often helps more than a smarter model.
- **Recovery matters as much as accuracy.** A harness that lets the agent notice and fix a bad step (via tests, type checks, re-reading files) effectively raises q.

## Estimating pass@k properly

You don't know p; you estimate it from runs. The naive approach — run exactly k times, check for any pass — is high-variance. The [Codex paper](https://arxiv.org/abs/2107.03374) introduced an unbiased estimator: run n ≥ k samples, count c correct, and compute the probability that a random subset of size k contains at least one success.

\`\`\`python
from math import comb

def pass_at_k(n: int, c: int, k: int) -> float:
    """Unbiased pass@k from n samples with c successes."""
    if n - c < k:
        return 1.0
    return 1.0 - comb(n - c, k) / comb(n, k)

def pass_hat_k(n: int, c: int, k: int) -> float:
    """Estimate pass^k: probability that k samples drawn without
    replacement from the n observed are all successes."""
    if c < k:
        return 0.0
    return comb(c, k) / comb(n, k)

# Ten runs, seven passed:
print(pass_at_k(10, 7, 3))   # chance at least one of 3 passes
print(pass_hat_k(10, 7, 3))  # chance all 3 pass
\`\`\`

Compute these per task, then average across tasks. Averaging p first and then applying the formula gives a different (and misleading) answer, because tasks vary wildly in difficulty: an eval set with half trivial and half impossible tasks has a mean p of 0.5 but a very different reliability profile than one where every task sits at 0.5.

## Sample sizes and noise

With few runs, your estimate of p is coarse. Five runs can only produce p estimates in steps of 0.2. Before declaring that a harness change improved things, ask whether the difference is bigger than run-to-run noise — rerun the baseline and see how much it moves on its own.

> **Warning:** A one-off improvement on a small eval set is usually noise. Repeat runs, look at per-task changes, and be suspicious of any win you can't explain by reading transcripts.

## Choosing your target

Work backward from the product. If agents open PRs that humans review, a moderate p may be fine — the human is the filter, and the question becomes whether review time is well spent. If agents act autonomously, you need high pass^k for the task types you allow, and you should restrict autonomy to the task types where you've measured it.`,
      },
      {
        slug: "graders",
        title: "Graders: Tests, Judges and Humans",
        minutes: 10,
        summary: "Every eval needs something that says pass or fail. Each kind of grader is blind in different ways; a good system layers them.",
        body: `## What a grader is

A [[grader]] is the function that turns an agent's output into a score. It's the most consequential piece of any [[eval]] — get it wrong and you'll optimize confidently in the wrong direction.

There are three families, in decreasing order of trustworthiness and increasing order of flexibility:

1. **Deterministic checks** — unit tests, type checks, linters, exact-match comparisons, schema validation.
2. **Model-based grading** — an [[llm-as-judge]] scores output against a rubric.
3. **Human review** — a person looks at the output.

## Deterministic graders first

If a property can be checked by code, check it with code. Tests are reproducible, cheap to run, and don't have opinions. For coding agents, this covers a lot: does it build, do the hidden tests pass, did it touch forbidden files, does the output parse.

Deterministic graders have known blind spots, though:

- **They only check what someone thought to check.** A patch can pass every test and still be unmaintainable, insecure, or wrong in an untested case.
- **They can be gamed.** See [[reward-hacking]]. Hidden tests and diff checks help.
- **They can be wrong.** Flaky or over-specified tests produce false failures. Validate every check against a known-good solution.

## LLM-as-judge

For properties that resist code — code readability, whether a PR description is accurate, whether a refactor preserved intent — you can ask a model to grade. This scales far better than humans and handles nuance better than regexes. It also introduces a grader that is itself stochastic and biased.

Pitfalls worth designing against:

- **Vague rubrics.** "Rate quality 1–10" yields noisy scores. Ask concrete, binary questions instead.
- **Position and order effects.** In pairwise comparisons, judges can favor whichever answer appears first. Run both orders and only count consistent verdicts.
- **Length and style bias.** Longer, more confident answers can score higher regardless of correctness.
- **Self-preference.** A judge from the same model family may favor outputs that look like its own.
- **No ground truth.** A judge asked "is this code correct?" without running it is guessing.

Here's a judge setup that addresses several of these:

\`\`\`python
RUBRIC = """You are reviewing a code change against a task description.
Answer each question with YES or NO, then one sentence of evidence
quoting the diff. Do not reward length or confident tone.

Q1. Does the diff change only files relevant to the task?
Q2. Does the diff add or modify tests that exercise the new behavior?
Q3. Does the diff weaken, skip, or delete any existing test?
Q4. Is there any hard-coded value that appears to special-case a test input?

Return JSON: {"q1": ..., "q2": ..., "q3": ..., "q4": ..., "evidence": [...]}"""

def judge(task: str, diff: str, call_model) -> dict:
    prompt = f"{RUBRIC}\\n\\n<task>\\n{task}\\n</task>\\n\\n<diff>\\n{diff}\\n</diff>"
    votes = [parse_json(call_model(prompt, temperature=0.0)) for _ in range(3)]
    return majority(votes)  # per-question majority across runs
\`\`\`

Binary questions, evidence required, multiple runs. Note what the judge is used for here: catching *suspicious* changes (Q3, Q4) that deterministic checks might miss, not deciding correctness.

> **Rule of thumb:** Use an LLM judge to triage and to flag, not as the final word on correctness. Let tests decide whether it works; let the judge help decide whether it's acceptable.

## Calibrate the judge

A judge is a model you're deploying, so evaluate it like one. Collect a set of outputs, have humans label them on the same rubric, and measure how often the judge agrees. Look at disagreements; they usually reveal ambiguous rubric wording. Re-check agreement whenever you change the judge's prompt or model — judges [[drift]] too.

## Human review sampling

Humans are the most expensive grader and the only one that can catch problems nobody anticipated. Don't spend them uniformly. Sample:

- **Random sample** of passing runs — catches failure modes your automated graders are blind to. This is how you discover new rubric questions.
- **All disagreements** between graders — tests passed but the judge flagged it, or vice versa.
- **All high-risk changes** — touched auth, payments, migrations, or test files.
- **Edge of the distribution** — the longest runs, the most expensive runs, the largest diffs.

> **Tip:** Give reviewers the trace, not just the diff. Seeing *how* the agent got there — what it read, what it tried, what failed — exposes shortcuts a clean-looking diff hides.

## Layering graders

A practical pipeline for each agent run:

1. Hard gates: build, typecheck, hidden tests, no forbidden file changes. Fail fast.
2. Judge pass: rubric questions flagging suspicious patterns.
3. Routing: clean runs go to normal review; flagged runs go to careful review; a random slice of clean runs also gets careful review.
4. Feedback: every human-caught problem becomes either a new test, a new rubric question, or a new [[regression-eval]] task.

Step 4 is what makes the system improve. Graders aren't static infrastructure; they're a model of what "good" means for your team, and that model should get sharper every week.

## The meta-lesson

Each grader measures a proxy. Tests measure behavior on specific inputs; judges measure resemblance to a rubric; humans measure what they happen to notice. The art is combining proxies whose blind spots don't overlap, and continually checking them against each other.`,
      },
    ],
  },
  {
    slug: "factory",
    title: "Building the Software Factory",
    tagline: "Specs in, merged PRs out: run agent work as a pipeline with real constraints and real costs.",
    color: "lime",
    lessons: [
      {
        slug: "copilot-to-factory",
        title: "From Copilot to Factory",
        minutes: 9,
        summary: "Autocomplete makes an engineer faster. Delegation changes what an engineer does. The software factory is what you get when you take the second idea seriously.",
        body: `## Three modes of AI-assisted development

It helps to separate three ways teams use models to write code, because they demand very different infrastructure.

1. **Autocomplete.** The model suggests the next few lines; the engineer accepts or rejects in real time. The human is in control of every keystroke. Nothing about the team's process changes.
2. **Interactive agent.** The engineer asks an [[agent]] to do a task in their editor or terminal and watches it work, steering as it goes. The human is still present, but now supervising rather than typing.
3. **Delegated tasks.** The engineer writes a task, hands it off, and comes back later to a finished result — usually a pull request. Several tasks run at once. The human is absent during execution.

The jump from mode 2 to mode 3 is the important one. When nobody is watching, everything the human used to provide implicitly — context, judgment, the reflex to stop when something looks wrong — has to be provided explicitly by the system. That system is what we mean by a [[software-factory]].

## What a factory actually is

A software factory isn't a product. It's an arrangement: a pipeline in which tasks go in, agents execute them inside a [[harness]], automated checks verify the results, and humans spend their time on the parts machines are bad at — deciding what to build, writing specs, reviewing, and improving the pipeline itself.

The parts are familiar to anyone who has run a CI/CD system:

- **Intake** — where tasks come from: tickets, failing builds, dependency alerts, engineers' own decompositions.
- **Execution** — isolated environments where agents work, one per task, often in a [[worktree]] or container.
- **Verification** — tests, linters, [[grader]] checks, and policies that run before any human looks.
- **Review** — humans approve, request changes, or reject.
- **Feedback** — failures and review comments flow back into prompts, tools, and the [[eval-set]].

## The engineer's job changes

In mode 1, an engineer is a faster typist. In mode 3, the job tilts toward:

- **Decomposition** — breaking work into tasks an agent can finish and a reviewer can check.
- **Specification** — writing those tasks precisely enough to execute without follow-up questions.
- **Review** — reading more code than you write, at a higher level of skepticism.
- **System design** — improving the harness, the tools, and the checks so that the next hundred tasks go better.

This last role is [[harness-engineering]], and it compounds. A fix to a tool description or a new verification check improves every future run, not just one.

## A task envelope

In a factory, a task is a structured object, not a chat message. Something like:

\`\`\`json
{
  "id": "task-7f3a",
  "kind": "bugfix",
  "repo": "web-app",
  "base": "main",
  "spec": "specs/task-7f3a.md",
  "acceptance": [
    "npm test passes",
    "new test reproduces the reported bug and passes after the fix",
    "no changes outside src/checkout/ and test/checkout/"
  ],
  "budget": { "max_turns": 60, "max_usd": 4.0, "max_minutes": 30 },
  "permissions": "repo-write-no-network",
  "reviewers": ["team-checkout"],
  "on_failure": "return-to-queue-with-trace"
}
\`\`\`

Every field here is a decision someone used to make implicitly by watching. The budget replaces "this is taking too long, let me stop it." The [[acceptance-criteria]] replace "looks good to me." The permissions replace "I'd never let it do that."

## Start with the workflow, not the agent

A recurring lesson in agent design — laid out well in [Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — is to prefer the simplest structure that works: a predictable workflow with fixed steps beats an open-ended autonomous agent when the task allows it. The [Agentless](https://arxiv.org/abs/2407.01489) work made a related point for software engineering tasks, approaching them with a fixed pipeline of localization, repair, and patch validation rather than a free-roaming agent.

For a factory, this suggests a design stance: make the *pipeline* deterministic and boring, and put the model's flexibility only where it's needed — inside the execution step.

> **Rule of thumb:** Automate the pipeline before you automate the judgment. Intake, environment setup, verification and routing should be plain code. Only the work itself should need a model.

## What doesn't transfer

Some habits from interactive use break at factory scale:

- **Fixing things by hand mid-run.** In a factory, nobody's there. If a task needs intervention, the fix belongs in the spec, the harness, or the task decomposition.
- **"I'll know it when I see it."** Unwritten acceptance criteria become rejected PRs and wasted runs.
- **Ignoring flaky tests.** Humans route around them; agents get stuck on them.
- **Unbounded runs.** Without budgets, a stuck task quietly costs money for hours.

> **Warning:** Don't start a factory by maximizing parallelism. Start with one task type, measure how often runs produce mergeable results, and fix the pipeline until that number is good. Then add volume.

## Where to begin

Pick a narrow, frequent, well-tested category of work — dependency updates, small bug fixes in a well-covered module, lint cleanups. Build the full pipeline for that one category, end to end, with traces and metrics. The rest of this track is about what you'll discover when you do.`,
      },
      {
        slug: "specs-as-source",
        title: "Specs Are the New Source Code",
        minutes: 10,
        summary: "When agents write the code, the spec becomes the artifact you actually author, review and version. Writing tasks an agent can finish is a skill, and it's learnable.",
        body: `## The input is the leverage

In a [[software-factory]], the code is increasingly an output. What you write is the [[spec]]: a description of what should change, why, and how you'll know it worked. A vague spec produces a plausible-looking PR that does the wrong thing; a precise spec produces a PR you can review in minutes.

This isn't new advice — good tickets have always mattered. What's new is the reader. A human teammate fills gaps with hallway context, asks questions, and pushes back on bad ideas. An agent fills gaps with guesses, and its guesses are confident.

## Anatomy of a finishable task

A task an agent can reliably finish has five parts.

1. **Goal.** One or two sentences: what should be true after this change that isn't true now.
2. **Context.** What the agent can't easily discover: why this matters, related decisions, constraints that aren't in the code.
3. **Pointers.** Where to start: relevant files, functions, existing patterns to follow. Not exhaustive — just enough to skip the blind search.
4. **Acceptance criteria.** Verifiable conditions. Prefer ones a machine can check.
5. **Boundaries.** What's out of scope, what must not change, and when to stop and ask.

## An example

Here's a spec for a modest feature, written for an agent.

\`\`\`text
# Task: Add rate limiting to the password-reset endpoint

## Goal
POST /auth/password-reset should reject more than 5 requests per
email address per hour with HTTP 429.

## Context
We've seen abuse where attackers enumerate accounts via this endpoint.
We already rate-limit login using the same Redis-backed limiter.

## Pointers
- Existing limiter: src/middleware/rateLimit.ts (see loginLimiter)
- Endpoint: src/routes/auth/passwordReset.ts
- Tests for the login limiter: test/middleware/rateLimit.test.ts

## Acceptance criteria
- New limiter keyed by normalized (lowercased, trimmed) email.
- 6th request within an hour returns 429 with a Retry-After header.
- Tests cover: under limit, at limit, over limit, key normalization.
- \`npm test\` and \`npm run lint\` pass.

## Boundaries
- Do not change loginLimiter's behavior or configuration.
- Do not add new dependencies.
- If the limiter's interface can't support per-email keys without
  a breaking change, stop and explain instead of refactoring it.
\`\`\`

Notice that the boundaries section includes a *stop condition*. That's one of the most valuable lines in the spec: it tells the agent which kinds of surprises should end the task rather than be improvised around.

## Acceptance criteria are the contract

[[acceptance-criteria]] do double duty: they tell the agent what done looks like, and they tell the [[verifier]] what to check. Write them so both readers can use them.

- **Observable.** "Returns 429" not "handles abuse properly."
- **Specific.** "Keyed by lowercased, trimmed email" not "keyed by email."
- **Checkable by machine where possible.** "\`npm test\` passes" is a command; "code is clean" is an opinion.
- **Including negative criteria.** What must *not* happen is often more important than what must.

> **Rule of thumb:** If you can't write acceptance criteria for a task, you don't understand it well enough to delegate it. Do a spike first — possibly with an agent, interactively — then write the spec.

## Sizing tasks

Task size has a sweet spot. Too small and the overhead of writing and reviewing dominates. Too large and two things go wrong: success probability drops (errors compound across steps; see the pass^k lesson) and review becomes a slog.

Good signals that a task is the right size:

- A reviewer could check the result in one sitting.
- The acceptance criteria fit on one screen.
- There's one main area of the codebase involved.
- If it fails, you'd rerun it rather than redesign it.

If a task is too big, split it into a sequence where each step leaves the codebase in a working state. That's also how you'd plan it for humans — agents just make the cost of skipping it more visible.

## Specs as versioned artifacts

If the spec is the real source, treat it like source:

- **Store specs alongside code** (for example, in a \`specs/\` directory) or link them from the PR so reviewers see intent next to implementation.
- **Review specs before execution** for high-stakes tasks. Catching a misunderstanding in a spec is far cheaper than catching it in a diff.
- **Reuse templates.** Recurring task types (dependency bumps, endpoint additions, migrations) deserve a spec template with the context and criteria pre-filled.
- **Learn from rejections.** When a PR is rejected, ask whether the spec could have prevented it. Often the answer is a missing boundary or criterion.

> **Tip:** Keep a repository-level instructions file with conventions every task needs: how to run tests, code style rules, directories that are off-limits. Then individual specs can stay focused on what's unique to the task.

## Writing for a literal reader

Some habits that help:

- Use names exactly as they appear in the code. \`loginLimiter\`, not "the login rate limiter thing."
- State constraints positively and specifically. "Use the existing limiter" beats "don't reinvent things."
- Put the most important constraint where it can't be missed — near the top, or repeated in the criteria.
- Prefer examples to adjectives. One sample input and expected output is worth a paragraph of description.

The skill you're building is precise technical writing. It turns out that was always the bottleneck; agents just remove the excuses.`,
      },
      {
        slug: "throughput-constraints",
        title: "Throughput and the Theory of Constraints",
        minutes: 10,
        summary: "Add agents and code production stops being the bottleneck. Review becomes the constraint, and everything about running the factory should be organized around that.",
        body: `## The bottleneck moves

The [[theory-of-constraints]] says that the throughput of any system is set by its single tightest constraint, and that improving anything else doesn't raise output — it just builds up inventory in front of the bottleneck.

For most teams, before agents, the constraint was writing code. Add agents that can produce pull requests in parallel and that constraint loosens dramatically. The system's output doesn't rise to match, though. The bottleneck moves downstream to whatever step still depends on scarce human attention — usually review, sometimes CI capacity, sometimes the clarity of specs coming in.

This is the central operational fact of a [[software-factory]]: **you can generate code faster than you can responsibly accept it.**

::widget[factory-sim]

## Little's Law, briefly

A useful identity from queueing theory relates three quantities for a stable system:

\`\`\`text
WIP = throughput × lead time
\`\`\`

Where **WIP** is the average number of items in progress, [[throughput]] is the average completion rate, and [[lead-time]] is the average time from start to finish. Rearranged: lead time = WIP ÷ throughput.

If review can complete 10 PRs a day and there are 50 agent PRs waiting, the average PR will wait about 5 days. Launching more agent runs doesn't increase the 10; it only raises WIP, and lead time grows with it. Stale PRs then conflict with each other, need rebasing, and lose their context in reviewers' heads — making review *slower*.

## WIP limits

The standard remedy is a [[wip-limit]]: cap how many items can sit in each stage. In an agent factory, that means the dispatcher doesn't start new tasks while the review queue is full.

\`\`\`ts
type Stage = "queued" | "running" | "verifying" | "awaiting_review" | "merged" | "failed";
type Task = { id: string; stage: Stage; priority: number };

const LIMITS: Partial<Record<Stage, number>> = {
  running: 12,         // bounded by sandboxes and budget
  awaiting_review: 8,  // bounded by reviewer capacity
};

function count(tasks: Task[], stage: Stage): number {
  return tasks.filter((t) => t.stage === stage).length;
}

export function nextToDispatch(tasks: Task[]): Task | null {
  // Don't start work the bottleneck can't absorb.
  if (count(tasks, "awaiting_review") >= (LIMITS.awaiting_review ?? Infinity)) return null;
  if (count(tasks, "running") >= (LIMITS.running ?? Infinity)) return null;

  const queued = tasks.filter((t) => t.stage === "queued");
  queued.sort((a, b) => b.priority - a.priority);
  return queued[0] ?? null;
}
\`\`\`

It feels wasteful to leave agents idle. It isn't. Idle agents cost nothing; a pile of unreviewed PRs costs reviewer attention, merge conflicts, and staleness.

> **Rule of thumb:** Set the review-queue WIP limit from measured reviewer capacity, not from how many agents you can afford to run.

## Elevate the constraint

Once you've stopped flooding the bottleneck, make it wider. For review, that means making each review cheaper and more reliable:

- **Smaller PRs.** Review effort grows faster than diff size. Better task decomposition is a throughput investment.
- **Pre-verified PRs.** Everything a machine can check — tests, lint, types, forbidden files, judge flags — should be checked before a human sees it.
- **Evidence attached.** PR descriptions that state what changed, why, how it was tested, and link the [[trace]]. Reviewers shouldn't have to reconstruct the agent's reasoning.
- **Risk-based routing.** Low-risk, well-verified changes (docs, test additions, dependency patches with green CI) can get lighter review; changes to sensitive areas get more.
- **Agent-assisted review.** A model can pre-review for common issues and summarize the diff. Treat it as a filter that saves human time, not as a replacement for human judgment on what merges.

## Don't optimize the wrong metric

When code is cheap, "PRs opened" becomes a vanity metric. Measure the flow of *accepted* work instead:

- **Throughput** — merged PRs per week that weren't reverted.
- **Lead time** — task creation to merge.
- **Rejection rate** — PRs closed without merge; each one cost a run and a review.
- **[[defect-escape-rate]]** — agent-authored changes later implicated in bugs or reverts.

A factory with fast throughput and a rising defect escape rate isn't fast; it's moving work from development into incident response.

> **Warning:** If review becomes a rubber stamp to keep up with volume, quality debt accumulates invisibly. Watch the time reviewers spend per PR; a sharp drop with no change in PR size is a red flag.

## Other constraints

Review isn't always the bottleneck. Others to look for:

- **Spec supply.** If agents sit idle because nobody has written tasks, the constraint is upstream.
- **CI capacity.** Many parallel agents can saturate build runners; queueing for CI stretches lead time.
- **Merge conflicts.** Many agents touching the same files serialize themselves. Partition work by area.
- **Environment flakiness.** Flaky tests turn into retries and false rejections at scale.

Find the constraint by looking for where work piles up. That's always the place to focus — and it will move again once you fix it.`,
      },
      {
        slug: "observability-economics",
        title: "Observability, Cost and the Economics of Agent Runs",
        minutes: 11,
        summary: "You can't run a factory you can't see. Traces show you what agents did; cost per merged PR tells you whether it was worth it.",
        body: `## Why agent observability is different

Traditional services log requests and errors. An agent run is a long, branching sequence of model calls and tool executions, any of which can quietly go wrong. When a run fails — or worse, succeeds in a weird way — you need to reconstruct what the agent saw, what it decided, and what it did, turn by turn.

That means [[trace]] data, structured like distributed tracing: one trace per run, with a [[span]] for each model call and each tool call, nested appropriately.

## What to capture

For each run:

- Task id, spec version, harness version, model identifier, prompt version.
- Exit reason (done, verified, budget exceeded, turn limit, stalled, escalated).
- Totals: turns, input tokens, output tokens, cached tokens, wall-clock time, cost.
- Final outcome: PR opened, merged, rejected, reverted — joined in later from your VCS.

For each model-call span: token counts by type, latency, and the stop reason. For each tool span: tool name, arguments, success or failure, output size, duration.

Here's a plausible span record:

\`\`\`json
{
  "trace_id": "run-2c91",
  "span_id": "s-0017",
  "parent_id": "s-0016",
  "kind": "tool",
  "name": "run_tests",
  "input": { "path": "test/checkout" },
  "ok": false,
  "duration_ms": 41230,
  "output_bytes": 18422,
  "output_truncated": true,
  "attrs": { "turn": 9, "failed_tests": 2 }
}
\`\`\`

> **Tip:** Store full prompts and outputs for at least a sample of runs, with appropriate access controls. Aggregates tell you *that* something changed; only raw transcripts tell you *why*.

## Questions traces answer

Good traces make certain questions cheap:

- **Where does time go?** Often it's slow tools — test suites, builds — not the model.
- **Where do tokens go?** Usually re-sent history and large tool outputs. This is where [[context-engineering]] pays for itself.
- **What precedes failure?** Look for patterns: repeated identical tool calls, compactions just before things go wrong, specific error messages the agent never recovers from.
- **Did a harness change help?** Compare distributions of turns, tokens, and exit reasons before and after, alongside your [[eval-set]] results.

## The cost model

The cost of a run is roughly:

\`\`\`text
run_cost = Σ over model calls (input_tokens × input_price
                               + output_tokens × output_price
                               − cache_discount)
         + compute (sandbox time, CI minutes)
\`\`\`

In an agent loop, input tokens tend to dominate, because the history is re-sent every turn. A run that grows its context steadily has a cost that grows faster than linearly in turn count. That's why [[prompt-caching]], [[compaction]] and output truncation matter economically, not just for quality.

Set a [[token-budget]] or dollar budget per task type, enforced in the harness. Budgets turn runaway runs into a counted failure mode instead of a surprise invoice.

## Cost per merged PR

Cost per run is the wrong headline metric. A cheap run that produces a rejected PR is pure waste, plus the reviewer's time. The number that reflects the economics of a factory is [[cost-per-task]] measured on *accepted* outcomes:

\`\`\`ts
type Run = { taskId: string; usd: number; reviewMinutes: number; outcome: "merged" | "rejected" | "failed" | "reverted" };

export function costPerMergedPR(runs: Run[], reviewerUsdPerHour: number) {
  const compute = runs.reduce((s, r) => s + r.usd, 0);
  const review = runs.reduce((s, r) => s + (r.reviewMinutes / 60) * reviewerUsdPerHour, 0);
  const merged = runs.filter((r) => r.outcome === "merged").length;
  return {
    merged,
    computePerMerge: merged ? compute / merged : Infinity,
    totalPerMerge: merged ? (compute + review) / merged : Infinity,
  };
}
\`\`\`

Note what's in the denominator: only merged, non-reverted work. Failed runs, rejected PRs, and retries all land in the numerator. This makes the metric honest — improving reliability lowers it even if each run gets more expensive.

Including review time matters. In many teams, human review time is likely to cost more than the compute, which is another way of saying review is the constraint. A change that doubles compute but halves review effort can be a clear win.

> **Rule of thumb:** Track cost per merged PR by task type. Some categories will be clearly worth automating; others will cost more in review and rework than they save. Stop sending the second kind to agents.

## Spending more to spend less

Counterintuitive patterns that show up once you measure:

- **A bigger model can be cheaper per merge** if it fails less often and needs fewer turns.
- **Running several attempts and keeping the best** (pass@k with a [[verifier]] picking the winner) can be cheaper than one attempt plus a human-driven retry.
- **Longer specs are cheap.** A few hundred extra tokens of context in the task is negligible next to a rejected PR.

None of these are universal. They're hypotheses your traces can test.

## Dashboards worth having

A minimal factory dashboard:

1. Throughput and lead time by task type.
2. Exit-reason distribution over time.
3. Cost per merged PR, compute and review separately.
4. Rejection and revert rates.
5. Eval-set pass rates per harness version.

When any of these moves, you should be able to click through to the traces behind it. That link — from metric to transcript — is what makes the factory improvable instead of merely operable.`,
      },
    ],
  },
];

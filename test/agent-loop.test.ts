import { describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tracks } from "../src/content/tracks.ts";

/**
 * Runs the agent loop exactly as the lesson prints it, against scripted model turns.
 * If the lesson's code drifts into something that would break a real provider, this fails.
 */
type Call = { id: string; name: string; input: unknown };
type Turn = { text: string; toolCalls: Call[] };
type Msg = { role: string; content: string; toolCalls?: Call[]; toolCallId?: string; isError?: boolean };
type Loop = (task: string, tools: unknown[]) => Promise<{ status: string; messages: Msg[] }>;

const lesson = tracks.flatMap((t) => t.lessons).find((l) => l.slug === "agent-loop")!;
const code = /```ts\n([\s\S]*?)```/.exec(lesson.body)![1]!;

const load = async (model: (messages: Msg[]) => Turn, tool: (c: Call) => Promise<{ ok: boolean; output: string }>) => {
  const src = code.replace(/^declare function (callModel|runTool)\b.*$/gm, "");
  const prelude = `const callModel = async (m: any) => (globalThis as any).__model(structuredClone(m));\nconst runTool = (c: any) => (globalThis as any).__tool(c);\n`;
  const dir = await mkdtemp(join(tmpdir(), "agent-loop-"));
  const file = join(dir, "loop.ts");
  await writeFile(file, prelude + src);
  (globalThis as any).__model = model;
  (globalThis as any).__tool = tool;
  return ((await import(file)) as { runAgent: Loop }).runAgent;
};

/** What the Anthropic and OpenAI APIs enforce: each tool result answers a call in the assistant turn before it. */
const answersVisibleCalls = (messages: Msg[]) => {
  let open = new Set<string>();
  for (const m of messages) {
    if (m.role === "assistant") open = new Set((m.toolCalls ?? []).map((c) => c.id));
    else if (m.role === "tool") {
      if (!open.has(m.toolCallId!)) return false;
      open.delete(m.toolCallId!);
    }
  }
  return true;
};

const edit: Call = { id: "call_1", name: "edit_file", input: { path: "src/date.ts", old_text: "parse(s)", new_text: "parse(s).toUTC()" } };
const tests: Call = { id: "call_2", name: "run_tests", input: { path: "src" } };

describe("the lesson's agent loop", () => {
  test("keeps tool calls so every tool result answers a visible call", async () => {
    const seen: Msg[][] = [];
    const script: Turn[] = [
      { text: "Normalize to UTC at the boundary.", toolCalls: [edit, tests] },
      { text: "Tests pass.", toolCalls: [] },
    ];
    const run = await load(
      (m) => (seen.push(m), script[seen.length - 1]!),
      async (c) => ({ ok: true, output: c.name === "run_tests" ? "148 passed" : "edited 1 location" }),
    );
    const out = await run("fix the failing date tests", []);
    expect(out.status).toBe("done");
    expect(seen).toHaveLength(2);
    // The second request is what a provider would validate.
    expect(answersVisibleCalls(seen[1]!)).toBe(true);
    expect(seen[1]!.map((m) => m.role)).toEqual(["user", "assistant", "tool", "tool"]);
    expect(seen[1]![1]!.toolCalls!.map((c) => c.id)).toEqual(["call_1", "call_2"]);
  });

  test("marks failed and throwing tools as errors and keeps going", async () => {
    let n = 0;
    const run = await load(
      () => (n++ === 0 ? { text: "", toolCalls: [edit, tests] } : { text: "Giving up on the edit.", toolCalls: [] }),
      async (c) => {
        if (c.name === "edit_file") return { ok: false, output: "edit_file failed: old_text appears 0 times" };
        throw new Error("runner crashed");
      },
    );
    const out = await run("task", []);
    expect(out.status).toBe("done");
    const results = out.messages.filter((m) => m.role === "tool");
    expect(results.map((m) => m.isError)).toEqual([true, true]);
    expect(results[1]!.content).toContain("runner crashed");
    expect(answersVisibleCalls(out.messages)).toBe(true);
  });

  test("stops at the turn cap when the model never finishes", async () => {
    let n = 0;
    const run = await load(
      () => ({ text: "", toolCalls: [{ ...tests, id: `call_${n++}` }] }),
      async () => ({ ok: true, output: "1 failed" }),
    );
    const out = await run("task", []);
    expect(out.status).toBe("turn_limit");
    expect(n).toBe(40);
  });

  test("stops when the token budget runs out", async () => {
    const run = await load(
      () => ({ text: "", toolCalls: [tests] }),
      async () => ({ ok: true, output: "x".repeat(200_000) }),
    );
    const out = await run("task", []);
    expect(out.status).toBe("budget_exceeded");
  });
});

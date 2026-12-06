import { describe, expect, test } from "bun:test";
import { glossary } from "../src/content/glossary.ts";
import { tracks } from "../src/content/tracks.ts";
import { esc, html, raw } from "../src/lib/html.ts";
import { renderMarkdown } from "../src/lib/md.ts";

describe("html", () => {
  test("escapes interpolations", () => expect(html`<b>${"<x>&'"}</b>`.value).toBe("<b>&lt;x&gt;&amp;&apos;</b>"));
  test("passes raw through", () => expect(html`${raw("<i>")}`.value).toBe("<i>"));
  test("esc handles null", () => expect(esc(null)).toBe(""));
});

describe("markdown", () => {
  test("headings get anchors and are collected", () => {
    const r = renderMarkdown("## Hello world\n\ntext");
    expect(r.headings).toEqual([{ depth: 2, text: "Hello world", id: "hello-world" }]);
    expect(r.html).toContain('id="hello-world"');
  });
  test("code is escaped and highlighted, never interpreted", () => {
    const r = renderMarkdown("```ts\nconst a = \"<script>\" // hi\n```");
    expect(r.html).not.toContain("<script>");
    expect(r.html).toContain('<i class="k">const</i>');
    expect(r.html).toContain('<i class="c">// hi</i>');
  });
  test("inline code protects its contents", () => expect(renderMarkdown("use `**not bold**`").html).toContain("<code>**not bold**</code>"));
  test("glossary links resolve", () => {
    const r = renderMarkdown("see [[agent]]", { term: (s) => (s === "agent" ? { term: "Agent", short: "x" } : undefined) });
    expect(r.html).toContain('href="/glossary#agent"');
  });
  test("widgets embed", () => expect(renderMarkdown("::widget[pass-at-k]", { widget: (n) => `<w ${n}>` }).html).toBe("<w pass-at-k>"));
  test("raw html in prose is escaped", () => expect(renderMarkdown("a <img onerror=x> b").html).toContain("&lt;img"));
});

describe("content integrity", () => {
  const slugs = new Set(glossary.map((g) => g.slug));
  test("every lesson renders and only links to real glossary terms", () => {
    for (const t of tracks)
      for (const l of t.lessons) {
        const r = renderMarkdown(l.body, { term: (s) => glossary.find((g) => g.slug === s) });
        expect(r.headings.length).toBeGreaterThan(1);
        for (const m of l.body.matchAll(/\[\[([a-z0-9-]+)\]\]/g)) expect(slugs.has(m[1]!)).toBe(true);
      }
  });
  test("glossary related links resolve", () => {
    for (const g of glossary) for (const r of g.related) expect(slugs.has(r)).toBe(true);
  });
});

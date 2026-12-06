import { esc } from "./html.ts";
import { icon } from "./icons.ts";

const CALLOUT_ICON: Record<string, string> = {
  note: icon("info", 15),
  tip: icon("bulb", 15),
  warning: icon("alert", 15),
  "rule-of-thumb": icon("ruler", 15),
};

/**
 * A deliberately small markdown renderer for our own content. Supports:
 * ## / ### headings (with anchors), paragraphs, **bold**, *em*, `code`,
 * fenced code, - and 1. lists, > blockquotes (callouts), [links](url),
 * [[glossary-slug]] links and ::widget[name] embeds.
 */
export interface MdOptions {
  term?: (slug: string) => { term: string; short: string } | undefined;
  widget?: (name: string) => string;
}

export interface Heading {
  depth: 2 | 3;
  text: string;
  id: string;
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 64);

const inline = (src: string, o: MdOptions): string => {
  // protect code spans first
  const codes: string[] = [];
  let s = src.replace(/`([^`]+)`/g, (_, c: string) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[\[([a-z0-9-]+)\]\]/g, (_, slug: string) => {
    const t = o.term?.(slug);
    if (!t) return slug;
    return `<a class="term" href="/glossary#${slug}" data-term="${slug}" data-short="${esc(t.short)}">${esc(t.term)}</a>`;
  });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_, t: string, u: string) => {
    const ext = u.startsWith("http");
    return `<a href="${u}"${ext ? ' rel="noopener" target="_blank"' : ""}>${t}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)]!);
};

const highlight = (code: string, lang: string): string => {
  // Minimal, fast token highlighter: comments, strings, keywords, numbers.
  const KW =
    /\b(const|let|var|function|return|if|else|for|while|await|async|import|from|export|type|interface|class|new|yield|true|false|null|undefined|def|in|of|try|catch|throw|break|continue)\b/g;
  const out: string[] = [];
  if (lang === "text" || lang === "") return esc(code);
  const hash = /^(bash|sh|python|py|text|yaml|toml)$/.test(lang);
  const re = hash
    ? /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g
    : /(\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g;
  let last = 0;
  for (const m of code.matchAll(re)) {
    const before = code.slice(last, m.index);
    out.push(esc(before).replace(KW, '<i class="k">$1</i>').replace(/\b(\d+(?:\.\d+)?)\b/g, '<i class="n">$1</i>'));
    out.push(m[1] ? `<i class="c">${esc(m[1])}</i>` : `<i class="s">${esc(m[2]!)}</i>`);
    last = m.index! + m[0].length;
  }
  const rest = code.slice(last);
  out.push(esc(rest).replace(KW, '<i class="k">$1</i>').replace(/\b(\d+(?:\.\d+)?)\b/g, '<i class="n">$1</i>'));
  return out.join("");
};

export const renderMarkdown = (src: string, o: MdOptions = {}): { html: string; headings: Heading[] } => {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  const headings: Heading[] = [];
  let i = 0;
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "), o)}</p>`);
    para = [];
  };
  while (i < lines.length) {
    const line = lines[i]!;
    const t = line.trim();
    const fence = /^```(\w*)/.exec(t);
    if (fence) {
      flush();
      const lang = fence[1] || "text";
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) buf.push(lines[i++]!);
      i++;
      const code = buf.join("\n");
      out.push(
        `<figure class="code"><figcaption>${lang === "text" ? "" : `<span>${esc(lang)}</span>`}<button class="copy" data-copy type="button">Copy</button></figcaption><pre><code data-lang="${esc(lang)}">${highlight(code, lang)}</code></pre></figure>`,
      );
      continue;
    }
    const w = /^::widget\[([a-z0-9-]+)\]$/.exec(t);
    if (w) {
      flush();
      out.push(o.widget ? o.widget(w[1]!) : "");
      i++;
      continue;
    }
    const h = /^(#{2,3})\s+(.*)$/.exec(t);
    if (h) {
      flush();
      const depth = h[1]!.length as 2 | 3;
      const id = slugify(h[2]!);
      headings.push({ depth, text: h[2]!.replace(/[*`]/g, ""), id });
      out.push(`<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${inline(h[2]!, o)}</h${depth}>`);
      i++;
      continue;
    }
    if (/^[-*]\s+/.test(t) || /^\d+\.\s+/.test(t)) {
      flush();
      const ordered = /^\d+\./.test(t);
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i]!.trim();
        const m = ordered ? /^\d+\.\s+(.*)$/.exec(l) : /^[-*]\s+(.*)$/.exec(l);
        if (m) items.push(m[1]!);
        else if (l && !/^(#|```|>|::)/.test(l) && items.length && /^\s+/.test(lines[i]!)) items[items.length - 1] += " " + l;
        else break;
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((x) => `<li>${inline(x, o)}</li>`).join("")}</${tag}>`);
      continue;
    }
    if (t.startsWith(">")) {
      flush();
      const buf: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) buf.push(lines[i++]!.trim().replace(/^>\s?/, ""));
      const body = buf.join(" ");
      const m = /^\*\*(Tip|Warning|Rule of thumb|Note)\s*[:.]?\s*\*\*\s*[:.]?\s*/i.exec(body);
      const label = m ? m[1]![0]!.toUpperCase() + m[1]!.slice(1).toLowerCase() : "Note";
      const kind = label.toLowerCase().replace(/\s+/g, "-");
      const rest = m ? body.slice(m[0].length) : body;
      out.push(`<aside class="callout ${kind}" role="note"><p class="callout-k">${CALLOUT_ICON[kind] ?? CALLOUT_ICON.note}${esc(label)}</p><p>${inline(rest, o)}</p></aside>`);
      continue;
    }
    if (!t) {
      flush();
      i++;
      continue;
    }
    para.push(t);
    i++;
  }
  flush();
  return { html: out.join("\n"), headings };
};

export const stripMarkdown = (s: string) =>
  s
    .replace(/```[\s\S]*?```/g, "")
    .replace(/::widget\[[^\]]+\]/g, "")
    .replace(/\[\[([a-z0-9-]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();

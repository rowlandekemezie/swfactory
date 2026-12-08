export type Kind = "paper" | "release" | "discussion" | "post";

export const KINDS: ReadonlyArray<{ id: Kind; label: string; glyph: string }> = [
  { id: "paper", label: "Papers", glyph: "∂" },
  { id: "release", label: "Releases", glyph: "⇡" },
  { id: "discussion", label: "Threads", glyph: "¶" },
  { id: "post", label: "Posts", glyph: "§" },
];

export interface Item {
  id: string;
  kind: Kind;
  title: string;
  url: string;
  source: string;
  author: string | null;
  summary: string;
  tags: string[];
  publishedAt: number;
  ingestedAt: number;
  relevance: number;
  points: number | null;
  comments: number | null;
  discussUrl: string | null;
  /** A picture for the item, when one exists and may be shown. */
  image?: ItemImage | null;
  /** The link failed two checks in a row: the page is gone or now redirects to a home page. */
  dead?: boolean;
  /** A short explainer written by a model from the source text and checked against it. */
  slides?: Carousel | null;
}

export interface Carousel {
  /** A question the story answers. */
  hook: string;
  /** One number from the source, copied as written. */
  stat: { value: string; label: string } | null;
  problem: string;
  steps: string[];
  result: string;
  why: string;
  /** Post text for the timeline. */
  caption: string;
  /** What the model read: a paper's abstract, the article itself, or our stored summary. */
  from: "abstract" | "article" | "summary";
  model: string;
  at: number;
}

export interface ItemImage {
  url: string;
  kind: "figure" | "og" | "mark";
  caption: string | null;
  credit: string | null;
}

/** Topic taxonomy. Order matters for display. */
export const TOPICS = [
  { id: "harness", label: "harness", hue: 38 },
  { id: "evals", label: "evals", hue: 190 },
  { id: "context", label: "context", hue: 265 },
  { id: "sandbox", label: "sandbox", hue: 0 },
  { id: "multi-agent", label: "multi-agent", hue: 310 },
  { id: "benchmarks", label: "benchmarks", hue: 150 },
  { id: "tooling", label: "tooling", hue: 210 },
  { id: "factory", label: "factory", hue: 85 },
  { id: "mcp", label: "mcp", hue: 20 },
  { id: "security", label: "security", hue: 350 },
  { id: "cost", label: "cost", hue: 55 },
] as const;
export type Topic = (typeof TOPICS)[number]["id"];

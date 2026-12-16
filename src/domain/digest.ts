import { urlKey } from "../ingest/identity.ts";
import { strength, titleNamesTopic } from "./classify.ts";
import type { Item } from "./model.ts";

/**
 * The week: the strongest stories of the last seven days, and a draft thread for X that
 * the author edits and posts. Picking is mechanical; the opinion is left to a person.
 */
export const WEEK_MS = 7 * 864e5;

/** The factory score without the freshness decay, so Monday's story competes with Sunday's. 0..99. */
export const weekScore = (i: Pick<Item, "relevance" | "points" | "comments" | "kind">) => Math.round(Math.min(99, strength(i) * 6));

const inWeek = (i: Item, now: number) => i.publishedAt > now - WEEK_MS && i.publishedAt <= now;

/** Strongest first; ties go to the newer story. */
const byStrength = <T extends Item>(items: ReadonlyArray<T>) =>
  items.map((i) => ({ i, s: strength(i) })).sort((a, b) => b.s - a.s || b.i.publishedAt - a.i.publishedAt).map((x) => x.i);

/**
 * The week's top stories, with some spread: at most two of each kind (papers outscore
 * everything on keywords alone), one release per repo, each link once (an HN thread about a
 * post we also carry), and no Bluesky posts, whose "title" is the post and reads badly as a headline.
 * A thread also needs a title that names the topic outright (`titleNamesTopic`).
 */
/**
 * A thread makes the week only if its title names the topic outright; the ingest gate is looser.
 * A Bluesky post's "title" is the post itself, so the title rule doesn't apply to it.
 */
const namesTopic = (i: Item) => i.kind !== "discussion" || i.id.startsWith("bsky:") || titleNamesTopic(i.title);

export const weekTop = <T extends Item>(items: ReadonlyArray<T>, now: number, n = 5): T[] => {
  const kinds = new Map<string, number>();
  const repos = new Set<string>();
  const links = new Set<string>();
  const picks: T[] = [];
  const headline = (i: T) => !i.id.startsWith("bsky:") && namesTopic(i);
  for (const i of byStrength(items.filter((i) => inWeek(i, now) && headline(i)))) {
    if (picks.length === n) break;
    const key = urlKey(i.url);
    if (links.has(key) || (kinds.get(i.kind) ?? 0) >= 2 || (i.kind === "release" && repos.has(i.source))) continue;
    links.add(key);
    kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
    if (i.kind === "release") repos.add(i.source);
    picks.push(i);
  }
  return picks;
};

/** Everything else from the week, strongest first. */
export const weekRest = <T extends Item>(items: ReadonlyArray<T>, picks: ReadonlyArray<T>, now: number, n = 20): T[] => {
  const taken = new Set(picks.map((p) => p.id));
  return byStrength(items.filter((i) => inWeek(i, now) && !taken.has(i.id) && namesTopic(i))).slice(0, n);
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 9–16", or "Nov 28 – Dec 5" across a month (UTC). */
export const weekRange = (now: number) => {
  const a = new Date(now - WEEK_MS);
  const b = new Date(now);
  const day = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return a.getUTCMonth() === b.getUTCMonth() ? `${day(a)}–${b.getUTCDate()}` : `${day(a)} – ${day(b)}`;
};

/**
 * A post's length as X counts it: every link is 23, Latin text and common punctuation 1 per
 * character, everything else (emoji, CJK, "…") 2. Close to X's own counter, not identical.
 */
export const xLength = (s: string) => {
  let n = 0;
  for (const ch of s.replace(/https?:\/\/\S+/g, "x".repeat(23))) {
    const c = ch.codePointAt(0)!;
    if (c === 0xfe0f) continue; // emoji presentation selector: part of the emoji before it
    n += c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037) ? 1 : 2;
  }
  return n;
};

export const X_LIMIT = 280;

/** Cut `s` to fit `max` as X counts it, ending in an ellipsis when cut. */
const clip = (s: string, max: number) => {
  if (xLength(s) <= max) return s;
  let out = "";
  for (const ch of s) {
    if (xLength(`${out}${ch}…`) > max) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
};

const n = (x: number) => x.toLocaleString("en-US");

/** Where a story came from, as one line: "Hacker News · 110 points, 142 comments". */
export const creditLine = (i: Item) => {
  if (i.kind === "paper") return "arXiv paper";
  if (i.kind === "release") return `${i.source} release`;
  const talk = [i.points != null ? `${n(i.points)} points` : "", i.comments != null ? `${n(i.comments)} comments` : ""].filter(Boolean).join(", ");
  return talk ? `${i.source} · ${talk}` : i.source;
};

/**
 * The author's own words, chosen by them: keep them verbatim. Everything else in the
 * thread is fact (titles, sources, links); the only opinion is the take they write each week.
 */
export const OPENER = (range: string) => `this week in AI coding agents (${range}): what swfactory ranked highest, and what I think.`;
export const CLOSING = (origin: string) => `the rest of the week, ranked: ${origin}/week\n\nwhat did I miss?`;

/** The line the author replaces with their own take; the draft never speaks for them. */
export const TAKE = "[your take]";

/** A thread: the opener and the author's take, one reply per story with its link, then the rest of the week. */
export const draftThread = (picks: ReadonlyArray<Item>, now: number, origin: string): string[] => {
  const replies = picks.map((p, k) => {
    const tail = `\n${creditLine(p)}\n${p.url}`;
    const head = `${k + 1}/ `;
    return `${head}${clip(p.title, X_LIMIT - xLength(head + tail))}${tail}`;
  });
  return [`${OPENER(weekRange(now))}\n\n${TAKE}`, ...replies, CLOSING(origin)];
};

/** One sentence of what a story says, for the author to react to; never posted. */
const gist = (i: Item) => {
  const s = i.summary.replace(/\s+/g, " ").trim();
  if (!s) return "";
  const first = /^(.{40,220}?[.!?])(\s|$)/.exec(s)?.[1] ?? s;
  return first.length > 220 ? `${first.slice(0, 219).trimEnd()}…` : first;
};

/**
 * The private brief sent to the author: what each pick says, one question to start the
 * take, and the thread with X's character counts. Not served by the site.
 */
export const weekBrief = (picks: ReadonlyArray<Item>, now: number, origin: string) => {
  const range = weekRange(now);
  if (!picks.length) return `swfactory, ${range}: a quiet week, nothing to post.\n`;
  const posts = draftThread(picks, now, origin);
  return [
    `swfactory, the week of ${range}`,
    "",
    `Your take goes in post 1, in your words. To start: what's your take on "${picks[0]!.title}"${/[?!.]$/.test(picks[0]!.title) ? "" : "?"}`,
    "",
    "The picks (the notes under each are for you, not for posting):",
    ...picks.flatMap((p, k) => [`${k + 1}. ${p.title}`, `   ${creditLine(p)} · ${p.url}`, ...(gist(p) ? [`   ${gist(p)}`] : [])]),
    "",
    `The thread (X counts every link as 23 characters):`,
    ...posts.map((t, k) => {
      const n = xLength(t);
      return `\n--- ${k + 1} of ${posts.length} · ${n}/${X_LIMIT}${n > X_LIMIT ? " TOO LONG" : ""}\n${t}`;
    }),
    "",
  ].join("\n");
};

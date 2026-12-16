/**
 * The week's private brief: the picks, what each one says, a question to start your take,
 * and the X thread with character counts. The site serves the picks; the draft stays here.
 *
 *   bun run week                     # reads https://swfactory.org/api/week.json
 *   bun run week https://<a deploy>  # reads another deploy's
 */
import { weekBrief } from "../src/domain/digest.ts";
import type { Item } from "../src/domain/model.ts";

const SITE = "https://swfactory.org";
const from = (process.argv[2] ?? SITE).replace(/\/+$/, "");
const res = await fetch(`${from}/api/week.json`);
if (!res.ok) throw new Error(`${from}/api/week.json: HTTP ${res.status}`);
const week = (await res.json()) as { generatedAt: string; picks: Item[] };
process.stdout.write(weekBrief(week.picks, Date.parse(week.generatedAt), SITE));

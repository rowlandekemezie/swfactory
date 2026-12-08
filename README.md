# swfactory

**The software factory, daily.** News, papers and hands-on lessons for engineers who build software with AI agents, and for the discipline around them: *harness engineering*.

**[swfactory.org](https://swfactory.org)** · [Learn](https://swfactory.org/learn) · [Lab](https://swfactory.org/lab) · [Glossary](https://swfactory.org/glossary) · [API](https://swfactory.org/about#api) · [llms.txt](https://swfactory.org/llms.txt)

## What's on it

- **Feed.** Papers from arXiv, releases from the main agent tools on GitHub, threads from Hacker News and Lobsters, posts from Bluesky and over thirty engineering blogs and newsletters. A cron job collects them every 30 minutes. *Latest* shows the newest first. *Top* ranks by a transparent factory score (relevance × engagement × a 96-hour freshness decay). Stories become slide carousels, written by Workers AI and checked against the source so no number is made up.
- **Learn.** Three tracks of four lessons each: Harness Engineering, Evals & Verification, and Building the Software Factory. Lessons include interactive widgets such as a context-budget visualizer, an agent-loop stepper and a pass@k calculator.
- **Lab.** Two toy simulators that run in the browser: a Monte-Carlo **harness simulator** (tools, context, compaction, verification) and a **factory floor** queueing model (agents, CI, reviewers, WIP limits, lead time). The Lab also links to [**Proofworks**](https://play.swfactory.org), a game about shipping software and proving it works ([its own repo](https://github.com/rowlandekemezie/proofworks)).
- **Glossary.** 50 terms, linked from every lesson.
- **For developers and agents.** A `⌘K` palette and full keyboard navigation (`?`). `curl swfactory.org` returns the front page in ANSI. There's an open JSON API, an Atom feed, `llms.txt` and `llms-full.txt`, and every lesson as Markdown at its URL plus `.md`.

```bash
curl swfactory.org
curl -s 'https://swfactory.org/api/items.json?kind=paper&limit=5' | jq '.items[].title'
curl https://swfactory.org/learn/harness/agent-loop.md
```

## How it works

```
 cron (every 30 min)                                  reader / crawler / agent
        │                                                       │
        ▼                                                       ▼
 Effect pipeline ── fetch → parse → classify → rank ──▶  D1 + FTS5  ◀── Worker: router, edge cache,
 (timeouts, retries,       arXiv · HN · Lobsters ·                       HTML · JSON · Atom · ANSI · Markdown
  bounded concurrency)     GitHub · Bluesky · RSS
        │
        ├─ pictures (og:image, arXiv figures) ─▶ Cloudflare Images
        ├─ link health (dead links, moves)
        └─ carousels ─▶ Workers AI, validated against the source text
```

One Cloudflare Worker does everything. It renders each page as plain HTML at the edge, serves the API, and runs four offset cron jobs (ingest, pictures, link checks, carousels), so each gets its own subrequest budget.

| Layer | What |
| --- | --- |
| Infrastructure | [Alchemy](https://alchemy.run) v2. The Worker, D1, cron, assets and custom domain are declared in TypeScript in `alchemy.run.ts` and `src/worker.ts` |
| Runtime | Cloudflare Workers; server-rendered HTML, Workers Cache API with stale-while-revalidate, ETags |
| Data | D1 (SQLite) with an FTS5 full-text index; migrations in `migrations/` |
| Logic | [Effect](https://effect.website) v4: typed errors, timeouts, exponential-backoff retries, bounded concurrency |
| Client | An ~8 KB (gzipped) entry module, plus code-split widgets and simulators loaded on demand. Speculation Rules prerendering and cross-document View Transitions. No framework |
| Search and AI answers | Per-page schema.org JSON-LD (Course, LearningResource, DefinedTermSet, FAQPage, ScholarlyArticle…), sitemap with `lastmod`, `llms.txt`, Markdown lessons |
| Analytics | PostHog (EU), proxied through the site's own origin at `/ph`. No cookies, IPs discarded, loaded only on the production domain |

## Run it locally

Needs [Bun](https://bun.sh).

```bash
bun install
bun run dev                    # builds the client and runs everything on workerd at http://localhost:1337
curl localhost:1337/__ingest   # local only: run the ingest pipeline now
```

```bash
bun test                       # parsers, ranking, link checks, carousel validation, content integrity, SEO
bun run typecheck
```

## Deploy your own

1. Point `src/site.ts` at your domain and repository, and set your own PostHog key in `src/analytics.ts`, or set it to `""` to turn analytics off.
2. Sign in to Cloudflare in the browser when the first deploy asks (`bunx alchemy profile edit` changes it later). In CI, export `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` instead. The token needs at least Workers Scripts:Edit, D1:Edit, Account Settings:Read and Secrets Store:Edit (Alchemy's state store keeps its credentials there and reads them through a preview Worker; Read alone is not enough). For a custom domain it also needs Zone:Read and Workers Routes:Edit on that zone.
3. Deploy:

```bash
bun run deploy                              # → https://swfactory-web-prod-….workers.dev
SWF_DOMAIN=example.com bun run deploy       # also attaches example.com and www.example.com
```

Alchemy keeps its state in your Cloudflare account, so the same stack deploys from your laptop or from CI. `.github/workflows/deploy.yml` type-checks, tests and deploys on every push to `main`. It needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; without them the deploy is skipped. The domain defaults to swfactory.org; a fork sets the `SWF_DOMAIN` variable to its own.

## Project layout

```
alchemy.run.ts        the stack: Worker + D1
src/worker.ts         Effect Worker: fetch handler and the four cron jobs
src/app.ts            router, edge cache, JSON API, terminal mode
src/site.ts           name, domain and tagline, used everywhere
src/ingest/           sources (arXiv, HN, Lobsters, GitHub, Bluesky, RSS/Atom), pictures, link health, carousels
src/db/items.ts       D1 repository: ranking, FTS5 search, related stories
src/domain/           taxonomy, classifier, factory score
src/render/           layout, pages, structured data, text formats (Atom, llms.txt, sitemap, ANSI)
src/content/          tracks and lessons, glossary, FAQ, seed reading list
client/               app shell, widgets, simulators, styles
scripts/              client build, share cards and icons
```

## Contributing

Issues and pull requests are welcome. Good first changes:

- **A source.** Add it to `src/ingest/sources.ts`, with a parser test in `test/` built from a saved response.
- **A lesson or glossary term.** Edit `src/content/`. `bun test` checks that every lesson renders and every glossary link resolves.
- **A fix to a ranking or classification rule.** See `src/domain/classify.ts`. Please include a test that shows the before and after.

Run `bun run typecheck && bun test` before you open a pull request.

The display font, Newsreader, is licensed under the SIL Open Font License; see `public/fonts/OFL-Newsreader.txt`.

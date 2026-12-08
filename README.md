<div align="center">

<a href="https://swfactory.org"><img src="public/favicon.svg" width="56" height="56" alt=""></a>

# swfactory

**The software factory, daily.**<br>
News, papers and hands-on lessons for engineers who build software with AI agents,<br>
and for the discipline around them: *harness engineering*.

[**swfactory.org**](https://swfactory.org) · [Learn](https://swfactory.org/learn) · [Lab](https://swfactory.org/lab) · [Play Proofworks](https://play.swfactory.org) · [API](https://swfactory.org/about#api) · [llms.txt](https://swfactory.org/llms.txt)

[![deploy](https://github.com/rowlandekemezie/swfactory/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/rowlandekemezie/swfactory/actions/workflows/deploy.yml)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![Effect v4](https://img.shields.io/badge/Effect-v4-1f2328)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

</div>

<br>

<a href="https://swfactory.org">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/home-dark.webp">
    <img src="docs/home-light.webp" alt="The swfactory home page: a timeline of papers, releases and threads, with source stories along the top and trending topics on the right">
  </picture>
</a>

## What's on it

- **Feed.** Papers from arXiv, releases from the main agent tools on GitHub, threads from Hacker News and Lobsters, and posts from Bluesky and over thirty engineering blogs and newsletters, collected every 30 minutes. *Latest* is newest first. *Top* ranks by a transparent factory score: relevance × engagement × a 96-hour freshness decay. Stories become slide carousels, written by Workers AI and checked against the source so no number is made up.
- **Learn.** Three tracks of four lessons: Harness Engineering, Evals & Verification, and Building the Software Factory, with interactive widgets such as a context-budget visualizer, an agent-loop stepper and a pass@k calculator.
- **Lab.** Two toy simulators that run in the browser: a Monte-Carlo **harness simulator** (tools, context, compaction, verification) and a **factory floor** queueing model (agents, CI, reviewers, WIP limits, lead time).
- **Glossary.** 50 terms, linked from every lesson.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://swfactory.org/learn/harness/context-engineering">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/lesson-dark.webp">
          <img src="docs/lesson-light.webp" alt="The context-budget widget: sliders for window size, prompt, tools and history, and a bar showing how full the context is">
        </picture>
      </a>
      <p align="center"><sub>The context-budget widget in <a href="https://swfactory.org/learn/harness/context-engineering"><i>Context Engineering</i></a></sub></p>
    </td>
    <td width="50%" valign="top">
      <a href="https://swfactory.org/lab/harness">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/lab-dark.webp">
          <img src="docs/lab-light.webp" alt="The harness simulator: task, model and tool settings on the left, success rate, cost and a histogram of 500 episodes on the right">
        </picture>
      </a>
      <p align="center"><sub>The <a href="https://swfactory.org/lab/harness">harness simulator</a>, a toy model with made-up rates</sub></p>
    </td>
  </tr>
</table>

## Proofworks

[![Proofworks: a six-stage pipeline on the factory floor, with unlocked checks and DORA metrics beside it](docs/proofworks.webp)](https://play.swfactory.org)

A free browser game from the same project, at **[play.swfactory.org](https://play.swfactory.org)**. You lay out a delivery pipeline and keep defects out of production. Every upgrade is a lesson in a real verification technique: property-based tests, model checking, TLA+ and Lean 4 proofs. Its source is in [rowlandekemezie/proofworks](https://github.com/rowlandekemezie/proofworks).

## For developers and agents

![curl swfactory.org prints the front page in the terminal, and the JSON API lists the latest papers](docs/terminal.webp)

```bash
curl swfactory.org
curl -s 'https://swfactory.org/api/items.json?kind=paper&limit=5' | jq '.items[].title'
curl https://swfactory.org/learn/harness/agent-loop.md
```

- `curl swfactory.org` returns the front page in ANSI.
- An open JSON API, an Atom feed, [`llms.txt`](https://swfactory.org/llms.txt) and `llms-full.txt`.
- Every lesson as Markdown at its URL plus `.md`.
- A `⌘K` palette and full keyboard navigation (press `?`).

## How it works

```mermaid
flowchart TB
  sources["<b>Sources</b><br/>arXiv · Hacker News · Lobsters · GitHub · Bluesky · 30+ blogs"]

  subgraph crons["Cron jobs (Effect)"]
    direction LR
    ingest["<b>Ingest</b> · 30 min<br/>fetch → parse →<br/>classify → rank"]
    pictures["<b>Pictures</b> · 10 min<br/>og:image and<br/>arXiv figures"]
    links["<b>Link health</b> · 10 min<br/>dead links and<br/>moved pages"]
    carousels["<b>Carousels</b> · 10 min<br/>Workers AI, checked<br/>against the source"]
  end

  db[("<b>D1</b><br/>SQLite + FTS5")]
  worker["<b>Worker</b><br/>router · edge cache · ETags · image resizing"]
  readers(["Readers, crawlers and agents"])

  sources --> ingest
  crons <--> db
  db --> worker
  worker -- "HTML · JSON · Atom · ANSI · Markdown · llms.txt" --> readers
```

One Cloudflare Worker does everything. It renders every page as plain HTML at the edge and serves the API. It also runs four cron jobs, offset from each other so each run gets its own subrequest budget. The jobs are Effect programs with typed errors, timeouts, exponential-backoff retries and bounded concurrency.

| Layer | What |
| --- | --- |
| Infrastructure | [Alchemy](https://alchemy.run) v2. The Worker, D1, cron, assets and custom domain are declared in TypeScript in `alchemy.run.ts` and `src/worker.ts` |
| Runtime | Cloudflare Workers; server-rendered HTML, Workers Cache API with stale-while-revalidate, ETags |
| Data | D1 (SQLite) with an FTS5 full-text index; migrations in `migrations/` |
| Logic | [Effect](https://effect.website) v4 |
| Client | An ~8 KB (gzipped) entry module, plus code-split widgets and simulators loaded on demand. Speculation Rules prerendering and cross-document View Transitions. No framework |
| Search and AI answers | Per-page schema.org JSON-LD (Course, LearningResource, DefinedTermSet, FAQPage, ScholarlyArticle…), a sitemap with `lastmod`, `llms.txt`, Markdown lessons |
| Analytics | PostHog (EU), proxied through the site's own origin at `/ph`. No cookies, IPs discarded, loaded only on the production domain |

## Run it locally

Needs [Bun](https://bun.sh).

```bash
bun install
bun run dev                    # build the client, serve on http://localhost:1337
curl localhost:1337/__ingest   # local only: run the ingest pipeline now
```

```bash
bun test                       # parsers, ranking, links, carousels, content, SEO
bun run typecheck
```

## Deploy your own

1. Point `src/site.ts` at your domain and repository. Set your own PostHog key in `src/analytics.ts`, or set it to `""` to turn analytics off.
2. Deploy. The first run opens a browser so you can sign in to Cloudflare; `bunx alchemy profile edit` changes the account later.

```bash
bun run deploy                              # → https://swfactory-web-prod-….workers.dev
SWF_DOMAIN=example.com bun run deploy       # also attaches example.com and www.example.com
```

Alchemy keeps its state in your Cloudflare account, so the same stack deploys from your laptop or from CI.

**From CI.** `.github/workflows/deploy.yml` type-checks, tests and deploys every push to `main`. Add two repository secrets; without them the deploy step is skipped.

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | A token with Workers Scripts:Edit, D1:Edit, Account Settings:Read and Secrets Store:Edit. For a custom domain, also Zone:Read and Workers Routes:Edit on that zone |

Secrets Store needs Edit, not Read, because Alchemy's state store keeps its credentials there. The domain defaults to swfactory.org; a fork sets the `SWF_DOMAIN` repository variable to its own.

## Project layout

```
alchemy.run.ts        the stack: Worker + D1
src/worker.ts         Effect Worker: fetch handler and the four cron jobs
src/app.ts            router, edge cache, JSON API, terminal mode
src/site.ts           name, domain and tagline, used everywhere
src/ingest/           sources, pictures, link health, carousels
src/db/items.ts       D1 repository: ranking, FTS5 search, related stories
src/domain/           taxonomy, classifier, factory score
src/render/           layout, pages, structured data, text formats (Atom, llms.txt, sitemap, ANSI)
src/content/          tracks and lessons, glossary, FAQ, seed reading list
client/               app shell, widgets, simulators, styles
scripts/              client build, share cards and icons
docs/                 README screenshots
```

## Contributing

Issues and pull requests are welcome. Good first changes:

- **A source.** Add it to `src/ingest/sources.ts`, with a parser test in `test/` built from a saved response.
- **A lesson or glossary term.** Edit `src/content/`. `bun test` checks that every lesson renders and every glossary link resolves.
- **A fix to a ranking or classification rule.** See `src/domain/classify.ts`, and include a test that shows the before and after.

Run `bun run typecheck && bun test` before you open a pull request.

## License

[MIT](LICENSE). The display font, Newsreader, is under the SIL Open Font License; see `public/fonts/OFL-Newsreader.txt`.

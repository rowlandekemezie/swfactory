# swfactory.xyz

**The software factory, shipped daily.** A news + learning site for engineers building software with agents, and for the discipline around them: *harness engineering*.

- **Feed**: papers (arXiv), releases (GitHub), threads (Hacker News, Lobsters), posts (Bluesky, 30+ engineering blogs) and the AINews digest, ingested every 30 minutes. **Latest** is newest-first, **Top** ranks by a transparent *factory score*, **Following** shows the sources you follow. Stories, slide carousels, `j`/`k` to move, double-tap to save.
- **Learn**: 3 tracks × 4 lessons on harness engineering, evals and verification, and building the software factory. Every lesson has interactive widgets (context-budget visualizer, agent-loop stepper, pass@k calculator), plus progress tracking and glossary hover cards.
- **Lab**: a Monte-Carlo **harness simulator** (tools × context × compaction × verification) and an animated **factory-floor** queueing simulator.
- **Dev-first**: `⌘K` palette, full keyboard nav (`?`), `curl swfactory.xyz` returns an ANSI front page, open JSON API, Atom feed, `llms.txt` / `llms-full.txt`, every lesson as `.md`.

## Stack

| Layer | What |
| --- | --- |
| Infra as code | [Alchemy](https://alchemy.run) v2: Worker, D1, cron, assets and domain in `alchemy.run.ts` + `src/worker.ts` |
| Runtime | Cloudflare Workers; server-rendered HTML, Workers Cache API with SWR, ETags |
| Data | D1 (SQLite) with an FTS5 full-text index; migrations in `migrations/` |
| Logic | [Effect](https://effect.website) v4: ingestion with typed errors, timeouts, exponential-backoff retries, bounded concurrency |
| Client | ~5 KB gz entry module, code-split islands (widgets, sims) loaded on demand; Speculation Rules prerender + cross-document View Transitions; no framework, no webfonts |
| Analytics | PostHog (EU), loaded when the page is idle and sent through our own origin at `/ph`; no cookies, nothing kept past the tab. Key and region in `src/analytics.ts` |

## Develop

```bash
bun install
bun run dev        # builds client, runs everything locally on workerd at http://localhost:1337
curl localhost:1337/__ingest   # (local only) run the ingest pipeline now
bun test           # parsers, ranking, markdown, content integrity
bun run typecheck
```

## Deploy

You need a Cloudflare API token (Workers Scripts:Edit, D1:Edit, Account Settings:Read; plus Zone:Read, DNS:Edit and Workers Routes:Edit on `swfactory.xyz` for the custom domain).

```bash
export CLOUDFLARE_API_TOKEN=...   CLOUDFLARE_ACCOUNT_ID=...
bun run deploy           # → https://swfactory-…workers.dev
bun run deploy:domain    # also attaches swfactory.xyz (zone must be on Cloudflare)
```

Or push to `main`. `.github/workflows/deploy.yml` checks, tests and deploys. Set the repo secret `CLOUDFLARE_API_TOKEN` and the variables `CLOUDFLARE_ACCOUNT_ID` and `SWF_DOMAIN=swfactory.xyz`.

## Layout

```
alchemy.run.ts        stack: Worker + D1
src/worker.ts         Effect-native Worker: fetch + cron
src/app.ts            router, edge cache, API, terminal mode
src/ingest/           sources (arXiv, HN, GitHub, RSS/Atom), XML, Effect pipeline
src/db/items.ts       D1 repository (ranking, FTS5 search, related)
src/domain/           taxonomy, classifier, factory score
src/render/           layout, pages, text formats (Atom, llms.txt, ANSI)
src/content/          tracks, glossary, seed reading list
client/               app shell, widgets, simulators, styles
```

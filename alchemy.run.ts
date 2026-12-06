import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { localState } from "alchemy/State";
import * as Effect from "effect/Effect";
import Web, { DB } from "./src/worker.ts";

/**
 * swfactory.xyz infrastructure: one Worker (SSR + cron ingest + static
 * assets) and one D1 database. `alchemy dev` runs it all locally on workerd;
 * `alchemy deploy` ships it to Cloudflare.
 *
 * State lives in your Cloudflare account (Alchemy's state-store Worker) for
 * real deploys, and on disk for local dev (SWF_LOCAL_STATE=1).
 */
export default Alchemy.Stack(
  "swfactory",
  {
    providers: Cloudflare.providers(),
    state: process.env.SWF_LOCAL_STATE ? localState() : Cloudflare.state(),
  },
  Effect.gen(function* () {
    const web = yield* Web;
    const db = yield* DB;
    return { url: web.url, database: db.databaseName };
  }),
);

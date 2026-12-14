// `recs` Edge Function: builds recommendation picks. verify_jwt is off (supabase/config.toml)
// because it is called two ways and checks each itself:
//   - by .github/workflows/recs-nightly.yml (every night) and by itself, with the CATALOG_CRON_SECRET
//     secret in the x-cron-secret header. The body is `{ hop, poolPage }` (empty = a new night:
//     hop 0, page 0). It answers 202 { state: "accepted" } at once and does the work in the background
//     (EdgeRuntime.waitUntil) for up to RECS_BUDGET_MS (100 seconds unless that secret says otherwise,
//     5-140 seconds). Work already started when the budget runs out can take ~26 s more (a TMDB
//     request) or ~50 s (an OpenAI request), so the budget must leave about 50 s of headroom under
//     Supabase's 150-second wall limit; the 100 s default does. If work is left, the run calls itself
//     with the next cursor; that call returns as soon as the next run has accepted.
//   - by the app with a signed-in person's own token (no secret): builds that person's picks now,
//     synchronously, and returns { state: "built" } (200) or { state: "recent" } (429, at most one
//     kick every 10 minutes), so the app can refetch picks right after.
// Without OPENAI_API_KEY nothing is fingerprinted; everything else still runs. Logs never include
// secrets, tokens or user ids. The logic lives in packages/catalog/src/handlers/recs.ts.
import {
  createEmbedder,
  handleRecsKick,
  handleRecsNightly,
  secretsMatch,
  type RecsCursor,
  type RecsDeps,
} from "@screenbuff/catalog";
import { CORS_HEADERS, env, json, tmdbFromEnv } from "../_shared/catalog-db.ts";
import { serviceClientFromEnv, userIdFromToken } from "../_shared/import-db.ts";
import { recsDb } from "../_shared/recs-db.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

/** How long one run keeps starting new work, from the RECS_BUDGET_MS secret: 100 s by default, 5-140 s. */
function budgetMs(): number {
  const n = Number(env("RECS_BUDGET_MS"));
  if (!Number.isFinite(n) || n <= 0) return 100_000;
  return Math.min(Math.max(Math.round(n), 5_000), 140_000);
}

const apiKey = env("OPENAI_API_KEY");
const sb = serviceClientFromEnv();
const deps: RecsDeps = {
  tmdb: tmdbFromEnv(),
  db: recsDb(sb),
  embedder: apiKey ? createEmbedder({ apiKey }) : null,
  now: () => Date.now(),
  budgetMs: budgetMs(),
};

function count(v: unknown, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : null;
}

/** Starts the next run. Returns once that run has accepted (it answers before working). */
async function callSelf(body: RecsCursor, secret: string): Promise<void> {
  const url = env("SUPABASE_URL");
  if (!url) return;
  try {
    const res = await fetch(`${url}/functions/v1/recs`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-cron-secret": secret },
      body: JSON.stringify(body),
    });
    await res.body?.cancel();
    if (res.status !== 202) console.warn(`recs: next run answered ${res.status}`);
  } catch (err) {
    // Tomorrow's nightly run starts again from the beginning.
    console.warn(`recs: could not start the next run (${err instanceof Error ? err.name : "error"})`);
  }
}

/** One nightly run, then the next call if one is needed. Never throws: it runs after the answer is sent. */
async function work(state: RecsCursor, secret: string): Promise<void> {
  try {
    const result = await handleRecsNightly(deps, state);
    console.log(`recs: hop ${state.hop} done`, JSON.stringify(result.done));
    if (result.next) await callSelf(result.next, secret);
  } catch (err) {
    console.error(`recs: run failed (${err instanceof Error ? err.message : "error"})`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, CORS_HEADERS);

  // The nightly call sends no body at all.
  let body: unknown = null;
  try {
    const text = await req.text();
    body = text.trim() === "" ? {} : JSON.parse(text);
  } catch {
    return json({ error: "bad_request" }, 400, CORS_HEADERS);
  }
  const fields = typeof body === "object" && body !== null ? (body as { hop?: unknown; poolPage?: unknown }) : {};

  const secret = env("CATALOG_CRON_SECRET");
  const providedSecret = req.headers.get("x-cron-secret");
  try {
    if (providedSecret !== null) {
      if (!secret || !secretsMatch(secret, providedSecret)) {
        return json({ error: "unauthorized" }, 401, CORS_HEADERS);
      }
      const hop = fields.hop === undefined ? 0 : count(fields.hop, 1000);
      const poolPage = fields.poolPage === undefined ? 0 : count(fields.poolPage, 100_000);
      if (hop === null || poolPage === null) return json({ error: "bad_request" }, 400, CORS_HEADERS);
      const run = work({ hop, poolPage }, secret);
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(run);
      else await run; // only outside Supabase's runtime
      return json({ state: "accepted" }, 202, CORS_HEADERS);
    }

    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const userId = token ? await userIdFromToken(sb, token) : null;
    if (!userId) return json({ error: "unauthorized" }, 401, CORS_HEADERS);
    const result = await handleRecsKick(deps, userId);
    return json(result.body, result.status, CORS_HEADERS);
  } catch (err) {
    console.error(`recs: unexpected error (${err instanceof Error ? err.message : "error"})`);
    return json({ error: "internal" }, 500, CORS_HEADERS);
  }
});

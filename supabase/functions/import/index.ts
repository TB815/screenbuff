// `import` Edge Function: the background worker that turns an import job's items into logs,
// watchlist entries, lists and favorites. verify_jwt is off (supabase/config.toml) because it is
// called two ways and checks each itself:
//   - by the app right after start_import(), as `{ job_id }` with the person's own token. Only the
//     job's owner may kick it (anyone else gets 403).
//   - by itself and by .github/workflows/import-worker.yml (hourly, to restart any chain
//     that stopped), with the CATALOG_CRON_SECRET secret in the x-cron-secret header. That runs the
//     given job, or the oldest one waiting.
// Once the caller is checked it answers 202 { state: "accepted" } at once and does the work in the
// background (EdgeRuntime.waitUntil), for up to IMPORT_BUDGET_MS (100 seconds unless that secret
// says otherwise, at most 140), inside Supabase's 150-second limit. If the hosted logs show
// WORKER_LIMIT or CPU-time errors, lower IMPORT_BUDGET_MS (see docs/runbook.md).
// Then, if items are left, or if this is a rescue chain ("drain", started by a secret call with no
// job id) that finished a job, it calls itself again; that call returns as soon as the next run has
// accepted. A drain keeps going until a run finds nothing waiting. The logic lives in
// packages/importers/src/worker.
import { describeError, isDrain, nextRun, runImport, type NextCall } from "@screenbuff/importers";
import { secretsMatch } from "@screenbuff/catalog";
import { catalogDbFromEnv, CORS_HEADERS, env, json, tmdbFromEnv } from "../_shared/catalog-db.ts";
import { importDb, jobOwner, serviceClientFromEnv, userIdFromToken } from "../_shared/import-db.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

/** How long one run works, from the IMPORT_BUDGET_MS secret: 100 s by default, 5-140 s. */
function budgetMs(): number {
  const n = Number(env("IMPORT_BUDGET_MS"));
  if (!Number.isFinite(n) || n <= 0) return 100_000;
  return Math.min(Math.max(Math.round(n), 5_000), 140_000);
}
const BUDGET_MS = budgetMs();
const MAX_INT = 2 ** 31 - 1;

const tmdb = tmdbFromEnv();
const sb = serviceClientFromEnv();
const db = importDb(sb);
const catalog = { tmdb, db: catalogDbFromEnv(), now: () => new Date() };

function isId(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_INT;
}

/** Starts the next run. Returns once that run has accepted (it answers before working). */
async function callSelf(body: NextCall, secret: string): Promise<void> {
  const url = env("SUPABASE_URL");
  if (!url) return;
  try {
    const res = await fetch(`${url}/functions/v1/import`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-cron-secret": secret },
      body: JSON.stringify(body),
    });
    await res.body?.cancel();
    if (res.status !== 202) console.warn(`import: next run answered ${res.status}`);
  } catch (err) {
    // The hourly cron picks the job up again.
    console.warn(`import: could not start the next run (${describeError(err)})`);
  }
}

/** One run, then the next call if one is needed. Never throws: it runs after the answer is sent. */
async function work(
  jobId: number | null,
  drain: boolean,
  secret: string | undefined,
): Promise<void> {
  try {
    const result = await runImport(
      { tmdb, db, catalog, clock: () => Date.now() },
      jobId,
      BUDGET_MS,
    );
    const next = nextRun({ jobId, drain }, result);
    if (next && secret) await callSelf(next, secret);
  } catch (err) {
    // The lease was released; the cron (or the person's next kick) retries.
    console.error(`import: run failed (${describeError(err)})`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, CORS_HEADERS);

  // The cron call sends no body at all.
  let body: unknown = null;
  try {
    const text = await req.text();
    body = text.trim() === "" ? {} : JSON.parse(text);
  } catch {
    return json({ error: "bad_request" }, 400, CORS_HEADERS);
  }
  const rawId =
    typeof body === "object" && body !== null ? (body as { job_id?: unknown }).job_id : undefined;
  if (rawId !== undefined && rawId !== null && !isId(rawId)) {
    return json({ error: "bad_request" }, 400, CORS_HEADERS);
  }
  const jobId = isId(rawId) ? rawId : null;

  const secret = env("CATALOG_CRON_SECRET");
  const providedSecret = req.headers.get("x-cron-secret");
  try {
    if (providedSecret !== null) {
      if (!secret || !secretsMatch(secret, providedSecret)) {
        return json({ error: "unauthorized" }, 401, CORS_HEADERS);
      }
    } else {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
      const userId = token ? await userIdFromToken(sb, token) : null;
      if (!userId) return json({ error: "unauthorized" }, 401, CORS_HEADERS);
      if (jobId === null) return json({ error: "bad_request" }, 400, CORS_HEADERS);
      if ((await jobOwner(sb, jobId)) !== userId) {
        return json({ error: "forbidden" }, 403, CORS_HEADERS);
      }
    }

    const fields = typeof body === "object" && body !== null ? (body as { drain?: unknown }) : {};
    const drain = isDrain({ job_id: jobId, drain: fields.drain }, providedSecret !== null);
    const run = work(jobId, drain, secret);
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(run);
    else await run; // only outside Supabase's runtime
    return json({ state: "accepted" }, 202, CORS_HEADERS);
  } catch (err) {
    console.error(`import: unexpected error (${describeError(err)})`);
    return json({ error: "internal" }, 500, CORS_HEADERS);
  }
});

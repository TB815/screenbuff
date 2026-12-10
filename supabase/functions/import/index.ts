// `import` Edge Function: the background worker that turns an import job's items into logs,
// watchlist entries, lists and favorites. verify_jwt is off (supabase/config.toml) because it is
// called two ways and checks each itself:
//   - by the app right after start_import(), as `{ job_id }` with the person's own token. Only the
//     job's owner may kick it (anyone else gets 403).
//   - by itself and by .github/workflows/import-worker.yml (every 10 minutes, to restart any chain
//     that stopped), with the CATALOG_CRON_SECRET secret in the x-cron-secret header. That runs the
//     given job, or the oldest one waiting.
// Each call works for up to 100 seconds. If items are left, it calls itself again in the
// background before answering. The logic lives in packages/importers/src/worker.
import { runImport } from "@screenbuff/importers";
import { secretsMatch } from "@screenbuff/catalog";
import { catalogDbFromEnv, CORS_HEADERS, env, json, tmdbFromEnv } from "../_shared/catalog-db.ts";
import { importDb, jobOwner, serviceClientFromEnv, userIdFromToken } from "../_shared/import-db.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

const BUDGET_MS = 100_000;
const MAX_INT = 2 ** 31 - 1;

const tmdb = tmdbFromEnv();
const sb = serviceClientFromEnv();
const db = importDb(sb);
const catalog = { tmdb, db: catalogDbFromEnv(), now: () => new Date() };

function isId(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_INT;
}

/** Starts the next run without waiting for it; the cron job catches it if this call is lost. */
function continueInBackground(jobId: number | null, secret: string) {
  const url = env("SUPABASE_URL");
  if (!url || typeof EdgeRuntime === "undefined") return;
  EdgeRuntime.waitUntil(
    fetch(`${url}/functions/v1/import`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-cron-secret": secret },
      body: JSON.stringify(jobId === null ? {} : { job_id: jobId }),
    })
      .then((res) => res.body?.cancel())
      .catch((err) => console.warn("import: could not start the next run", err)),
  );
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

    const result = await runImport(
      { tmdb, db, catalog, clock: () => Date.now() },
      jobId,
      BUDGET_MS,
    );
    if (result.state === "more" && secret) continueInBackground(result.jobId, secret);
    return json({ state: result.state }, 202, CORS_HEADERS);
  } catch (err) {
    console.error("import: unexpected error", err);
    return json({ error: "internal" }, 500, CORS_HEADERS);
  }
});

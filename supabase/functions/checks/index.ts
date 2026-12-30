// `checks` Edge Function: reads new text before others can see it. verify_jwt is off
// (supabase/config.toml) because it is called two ways and checks each itself:
//   - by a regular sweep (the database's timer, and GitHub Actions as its backup), with the
//     CATALOG_CRON_SECRET secret in the x-cron-secret header;
//   - by the app with a signed-in person's own token, right after they post. That only wakes the queue.
// Both get the same 202 { state: "accepted" } at once, which says nothing about what is waiting, and the
// work goes on in the background (EdgeRuntime.waitUntil). New work is started for up to 40 seconds for
// the sweep, 20 for a person; finishing can take about 80 more (20 for the free check, 30 for each of
// two questions to Claude), so 120 in all, which stays under Supabase's 150-second limit. Work cut off
// anyway is handed out again by the database when its lease runs out. Only the sweep sorts reports and
// looks for review bombing. With the checks switched off in the database, nothing is done and nobody is
// called. Without OPENAI_API_KEY no text can be read: that is logged as an error and treated as an outage of
// the free check, and nobody is called. Without ANTHROPIC_API_KEY, Claude is never asked. Logs hold counts and status codes only.
// The logic lives in packages/catalog/src/handlers/checks.ts.
import { secretsMatch } from "@screenbuff/catalog";
import {
  createJudge,
  createModerator,
  createWaker,
  runChecks,
  type ChecksDeps,
} from "@screenbuff/catalog/checks";
import { CORS_HEADERS, env, json } from "../_shared/catalog-db.ts";
import { checksDb } from "../_shared/checks-db.ts";
import { serviceClientFromEnv, userIdFromToken } from "../_shared/import-db.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

const SWEEP_BUDGET_MS = 40_000;
const WAKE_BUDGET_MS = 20_000;

const openaiKey = env("OPENAI_API_KEY");
const anthropicKey = env("ANTHROPIC_API_KEY");
const sb = serviceClientFromEnv();
const deps: ChecksDeps = {
  db: checksDb(sb),
  moderator: openaiKey ? createModerator({ apiKey: openaiKey }) : null,
  judge: anthropicKey ? createJudge({ apiKey: anthropicKey }) : null,
  now: () => Date.now(),
};

/** One run. Never throws: it goes on after the answer is sent. */
async function run(budgetMs: number, sweep: boolean): Promise<void> {
  const { texts, flagged, errors } = await runChecks(deps, budgetMs, sweep);
  if (texts && texts.claimed + texts.claudeCalls > 0)
    console.log("checks: run done", JSON.stringify(texts));
  if (flagged > 0) console.log(`checks: unusual ratings on ${flagged} title(s)`);
  // checks-db.ts puts only a function name and an error code in its messages.
  for (const error of errors) console.error(`checks: run failed (${error})`);
}
const wake = createWaker(run, () => Date.now(), SWEEP_BUDGET_MS);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, CORS_HEADERS);

  try {
    const providedSecret = req.headers.get("x-cron-secret");
    if (providedSecret !== null) {
      const secret = env("CATALOG_CRON_SECRET");
      if (!secret || !secretsMatch(secret, providedSecret)) {
        return json({ error: "unauthorized" }, 401, CORS_HEADERS);
      }
    } else {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
      if (!token || !(await userIdFromToken(sb, token)))
        return json({ error: "unauthorized" }, 401, CORS_HEADERS);
    }
    const sweep = providedSecret !== null;
    const work = wake(sweep ? SWEEP_BUDGET_MS : WAKE_BUDGET_MS, sweep);
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work);
    else await work; // only outside Supabase's runtime
    return json({ state: "accepted" }, 202, CORS_HEADERS);
  } catch (err) {
    console.error(`checks: unexpected error (${err instanceof Error ? err.name : "error"})`);
    return json({ error: "internal" }, 500, CORS_HEADERS);
  }
});

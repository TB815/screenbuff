// The import worker's main loop. Each run leases one job, works through its pending items until
// they run out or the time budget is spent, and says whether more runs are needed. Runs are
// chained by the `import` Edge Function, and a cron job restarts any chain that stopped. Items are
// only ever taken while pending, so a run that stops halfway never writes an item twice.
import { applyItem } from "./apply.ts";
import type { WorkerDeps } from "./deps.ts";

const BATCH_SIZE = 50;

export type RunResult = { jobId: number | null; state: "idle" | "done" | "more" };

export async function runImport(
  deps: WorkerDeps,
  jobId: number | null,
  budgetMs: number,
): Promise<RunResult> {
  const { db, clock } = deps;
  const started = clock();
  const outOfTime = () => clock() - started >= budgetMs;

  const claimed = await db.claim(jobId);
  if (claimed === null) return { jobId, state: "idle" };

  try {
    for (;;) {
      const job = await db.job(claimed);
      if (!job || job.status !== "running") return { jobId: claimed, state: "done" };

      const items = await db.pendingItems(claimed, BATCH_SIZE);
      for (const item of items) {
        if (outOfTime()) {
          await db.finishIfDone(claimed); // refreshes the counts the person sees
          await db.release(claimed);
          return { jobId: claimed, state: "more" };
        }
        if ((await applyItem(deps, item)) === "cancelled") return { jobId: claimed, state: "done" };
      }

      // Also catches items the person matched by hand while this run was going.
      if ((await db.finishIfDone(claimed)) === "done") return { jobId: claimed, state: "done" };
      if (outOfTime()) {
        await db.release(claimed);
        return { jobId: claimed, state: "more" };
      }
    }
  } catch (err) {
    await db.release(claimed).catch(() => {});
    throw err;
  }
}

/** The body the `import` function sends itself: a job to continue, and whether it is draining. */
export type NextCall = { job_id?: number; drain?: boolean };

/**
 * Whether a call is part of a drain (a rescue chain that runs every waiting job). Only calls that
 * carry the cron secret can drain: one without a job id starts a drain, and its continuations
 * pass `drain: true` on. A person's kick never drains, whatever its body says.
 */
export function isDrain(body: { job_id?: unknown; drain?: unknown }, viaSecret: boolean): boolean {
  if (!viaSecret) return false;
  return body.job_id === undefined || body.job_id === null || body.drain === true;
}

/**
 * What the `import` function does after a run: call itself again with this body, or stop (null).
 * A job with items left continues (keeping the drain flag). A drain run that finished a job looks
 * for the next waiting one, until a run finds nothing (idle), so one cron call drains them all.
 */
export function nextRun(
  request: { jobId: number | null; drain: boolean },
  result: RunResult,
): NextCall | null {
  if (result.state === "more" && result.jobId !== null) {
    return request.drain ? { job_id: result.jobId, drain: true } : { job_id: result.jobId };
  }
  if (result.state === "done" && request.drain) return {};
  return null;
}

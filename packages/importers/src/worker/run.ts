// The import worker's main loop. Each run leases one job, works through its pending items until
// they run out or the time budget is spent, and says whether more runs are needed. Runs are
// chained by the `import` Edge Function, and a cron job restarts any chain that stopped. Items are
// only ever taken while pending, so a run that stops halfway never writes an item twice.
// An item that hit something passing (TMDB down) is put back for a later run and not tried again
// in this one; when only such items are left, the run stops ("later") and the job waits a while
// (the hourly cron picks it up), so a run never spins on the same item.
import { applyItem } from "./apply.ts";
import type { WorkerDeps } from "./deps.ts";

const BATCH_SIZE = 50;
/** How long a job whose remaining items all hit a passing error waits before the next try. */
export const RETRY_DELAY_SECONDS = 600;

export type RunResult = { jobId: number | null; state: "idle" | "done" | "more" | "later" };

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

  const retrying = new Set<number>(); // put back for a later run; not tried again in this one
  let after = 0; // walks the job in file order
  let progressed = false; // since this pass through the file started

  try {
    for (;;) {
      const job = await db.job(claimed);
      if (!job || job.status !== "running") return { jobId: claimed, state: "done" };

      const items = await db.pendingItems(claimed, BATCH_SIZE, after);
      for (const item of items) {
        after = item.id;
        if (retrying.has(item.id)) continue;
        if (outOfTime()) {
          await db.finishIfDone(claimed); // refreshes the counts the person sees
          await db.release(claimed);
          return { jobId: claimed, state: "more" };
        }
        const outcome = await applyItem(deps, item);
        if (outcome === "cancelled") return { jobId: claimed, state: "done" };
        if (outcome === "retry") retrying.add(item.id);
        else progressed = true;
      }

      if ((await db.finishIfDone(claimed)) === "done") return { jobId: claimed, state: "done" };
      if (items.length < BATCH_SIZE) {
        // End of the file, with items still pending: ones the person matched by hand during this
        // run (go round again), or only ones put back for later (stop and wait).
        if (!progressed) {
          await db.release(claimed, RETRY_DELAY_SECONDS);
          return { jobId: claimed, state: "later" };
        }
        after = 0;
        progressed = false;
      }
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
 * A job told to wait ("later") stops its own chain; a drain moves on to the next job, which
 * cannot be this one again (it is leased until its wait is over).
 */
export function nextRun(
  request: { jobId: number | null; drain: boolean },
  result: RunResult,
): NextCall | null {
  if (result.state === "more" && result.jobId !== null) {
    return request.drain ? { job_id: result.jobId, drain: true } : { job_id: result.jobId };
  }
  if ((result.state === "done" || result.state === "later") && request.drain) return {};
  return null;
}

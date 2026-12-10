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

/**
 * What the `import` function does after a run: call itself again with this body, or stop (null).
 * A job with items left continues. A rescue run (started without a job id) that finished a job
 * looks for the next waiting one, until a run finds nothing (idle), so one cron call drains them all.
 */
export function nextRun(requested: number | null, result: RunResult): { job_id?: number } | null {
  if (result.state === "more" && result.jobId !== null) return { job_id: result.jobId };
  if (result.state === "done" && requested === null) return {};
  return null;
}

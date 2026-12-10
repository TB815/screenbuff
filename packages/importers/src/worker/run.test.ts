import { describe, expect, it, vi } from "vitest";
import { TmdbError } from "@screenbuff/catalog";
import type { ImportItem } from "../types.ts";
import { bundleFor, fakeImportDb, fakeTmdb, logItem, movie, workerDeps } from "./fakes.ts";
import { isDrain, nextRun, RETRY_DELAY_SECONDS, runImport } from "./run.ts";

/** A clock that only moves when a test says so. */
function manualClock() {
  let now = 0;
  return { read: () => now, advance: (ms: number) => (now += ms) };
}

describe("runImport", () => {
  it("is idle when there is no job to claim", async () => {
    const db = fakeImportDb();
    db.state.status = "done";
    const r = await runImport(
      workerDeps(db, null, () => 0),
      null,
      1000,
    );
    expect(r).toEqual({ jobId: null, state: "idle" });
  });

  it("works through every item and finishes the job", async () => {
    const items = [1, 2, 3].map((n) => logItem(`r${n}`, movie(`Film ${n}`, 2000)));
    const db = fakeImportDb({
      items,
      cache: { "letterboxd:film 1|2000": 10, "letterboxd:film 2|2000": 20 },
    });
    const r = await runImport(
      workerDeps(db, null, () => 0),
      1,
      1000,
    );
    expect(r).toEqual({ jobId: 1, state: "done" });
    expect(db.counts()).toMatchObject({ applied: 2, unmatched: 1, pending: 0 });
    expect(db.state.status).toBe("done");
  });

  it("worker_resumes_after_time_budget", async () => {
    // 10 items: 6 apply, 2 are skipped as already imported, 2 can't be matched.
    const items: ImportItem[] = Array.from({ length: 10 }, (_, i) =>
      logItem(`r${i}`, movie(`Film ${i}`, 2000)),
    );
    const cache: Record<string, number> = {};
    for (let i = 0; i < 8; i++) cache[`letterboxd:film ${i}|2000`] = 100 + i;
    const clock = manualClock();
    const db = fakeImportDb({
      items,
      cache,
      applyAs: (item) => {
        clock.advance(34); // three items pass the 100 ms budget
        return item.ref === "r6" || item.ref === "r7"
          ? { status: "skipped", reason: "already_imported" }
          : { status: "applied" };
      },
    });
    const deps = workerDeps(db, null, clock.read);

    const first = await runImport(deps, null, 100);
    expect(first).toEqual({ jobId: 1, state: "more" });
    expect(db.counts()).toMatchObject({ applied: 3, pending: 7 });
    expect(db.release).toHaveBeenCalledWith(1);
    expect(db.state.status).toBe("running");

    const second = await runImport(deps, null, 1_000_000);
    expect(second).toEqual({ jobId: 1, state: "done" });
    const c = db.counts();
    expect(c).toMatchObject({ applied: 6, skipped: 2, unmatched: 2, failed: 0, pending: 0 });
    expect(c.applied + c.skipped + c.unmatched).toBe(10);
    // No item was written twice.
    expect(db.items.every((i) => i.applyCount <= 1)).toBe(true);
    expect(db.apply).toHaveBeenCalledTimes(8);
  });

  it("tmdb_failure_retries_the_item_on_later_runs_then_fails_it_not_the_job", async () => {
    const tmdb = fakeTmdb({
      movie: vi.fn(async (id: number) => {
        if (id === 2) throw new TmdbError(500, "TMDB 500 for /movie/2");
        return bundleFor("movie", id);
      }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const items = [1, 2, 3].map((n) => logItem(`r${n}`, movie(`Film ${n}`, 2000, { tmdbId: n })));
    const db = fakeImportDb({ items });
    const deps = workerDeps(db, tmdb, () => 0);

    // First run: the others go in; the TMDB one waits for a later run.
    expect(await runImport(deps, 1, 1000)).toEqual({ jobId: 1, state: "later" });
    expect(db.items.map((i) => i.status)).toEqual(["applied", "pending", "applied"]);
    expect(db.release).toHaveBeenLastCalledWith(1, RETRY_DELAY_SECONDS);
    // While it waits, nothing can claim the job.
    expect(await runImport(deps, 1, 1000)).toEqual({ jobId: 1, state: "idle" });

    // Second try on the next run, third on the one after: then it is failed and the job done.
    db.state.leased = false;
    expect(await runImport(deps, 1, 1000)).toEqual({ jobId: 1, state: "later" });
    db.state.leased = false;
    expect(await runImport(deps, 1, 1000)).toEqual({ jobId: 1, state: "done" });
    expect(db.items[1]).toMatchObject({
      status: "failed",
      reason: "tmdb_unavailable",
      attempts: 3,
    });
    expect(db.state.status).toBe("done");
    warn.mockRestore();
  });

  it("never spins on items that keep failing: each is tried once per run", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // More items than one batch, every one hitting TMDB trouble.
    const items = Array.from({ length: 120 }, (_, n) =>
      logItem(`r${n}`, movie(`Film ${n}`, 2000, { tmdbId: n + 1 })),
    );
    const db = fakeImportDb({ items });
    const r = await runImport(
      workerDeps(db, fakeTmdb(), () => 0),
      1,
      1000,
    );
    expect(r).toEqual({ jobId: 1, state: "later" });
    expect(db.deferItem).toHaveBeenCalledTimes(120);
    expect(db.items.every((i) => i.status === "pending" && i.attempts === 1)).toBe(true);
    warn.mockRestore();
  });

  it("keeps going when the person matched an item while the job was running", async () => {
    const db = fakeImportDb({ items: [logItem("r1", movie("Gone Girl", 2014))] });
    // The first finish check sees an item the person just put back in line.
    db.finishIfDone.mockImplementationOnce(async () => {
      db.items.push({
        id: 2,
        payload: logItem("r2", movie("Heat", 1995)),
        titleId: 77,
        status: "pending",
        reason: null,
        applyCount: 0,
        attempts: 0,
      });
      return "more";
    });
    const r = await runImport(
      workerDeps(db, null, () => 0),
      1,
      1000,
    );
    expect(r.state).toBe("done");
    expect(db.items[1]).toMatchObject({ status: "applied", titleId: 77 });
  });

  it("stops when the job is cancelled", async () => {
    const items = [1, 2, 3].map((n) => logItem(`r${n}`, movie(`Film ${n}`, 2000)));
    const db = fakeImportDb({
      items,
      cache: { "letterboxd:film 1|2000": 10, "letterboxd:film 2|2000": 20 },
      applyAs: () => {
        db.state.status = "cancelled";
        return { status: "applied" };
      },
    });
    const r = await runImport(
      workerDeps(db, null, () => 0),
      1,
      1000,
    );
    expect(r.state).toBe("done");
    expect(db.counts()).toMatchObject({ applied: 1, pending: 2 });
  });

  it("releases the lease when something unexpected breaks", async () => {
    const db = fakeImportDb({ items: [logItem("r1", movie("Heat", 1995))] });
    db.pendingItems.mockRejectedValueOnce(new Error("database down"));
    await expect(
      runImport(
        workerDeps(db, null, () => 0),
        1,
        1000,
      ),
    ).rejects.toThrow("database down");
    expect(db.release).toHaveBeenCalledWith(1);
  });
});

describe("isDrain", () => {
  it("a secret call with no job id starts a drain", () => {
    expect(isDrain({}, true)).toBe(true);
  });

  it("a secret call keeps the drain flag it was given", () => {
    expect(isDrain({ job_id: 3, drain: true }, true)).toBe(true);
    expect(isDrain({ job_id: 3 }, true)).toBe(false);
  });

  it("a user kick never drains, whatever it sends", () => {
    expect(isDrain({ job_id: 3, drain: true }, false)).toBe(false);
    expect(isDrain({}, false)).toBe(false);
  });
});

describe("nextRun", () => {
  it("continues the same job while items are left", () => {
    expect(nextRun({ jobId: 7, drain: false }, { jobId: 7, state: "more" })).toEqual({ job_id: 7 });
  });

  it("a drain chain survives a job that needs more than one run", () => {
    // The hourly rescue call: no job id.
    const first = nextRun({ jobId: null, drain: true }, { jobId: 3, state: "more" });
    expect(first).toEqual({ job_id: 3, drain: true });
    // Its continuation finishes job 3, then looks for the next waiting job.
    const second = nextRun({ jobId: 3, drain: isDrain(first!, true) }, { jobId: 3, state: "done" });
    expect(second).toEqual({});
    // That run finds nothing: the chain ends.
    expect(
      nextRun({ jobId: null, drain: isDrain(second!, true) }, { jobId: null, state: "idle" }),
    ).toBeNull();
  });

  it("a kicked job stops when it is done", () => {
    expect(nextRun({ jobId: 7, drain: false }, { jobId: 7, state: "done" })).toBeNull();
    expect(nextRun({ jobId: 7, drain: false }, { jobId: 7, state: "idle" })).toBeNull();
  });
});

describe("nextRun with a job told to wait", () => {
  it("a kicked job that has to wait stops its chain; the cron picks it up later", () => {
    expect(nextRun({ jobId: 7, drain: false }, { jobId: 7, state: "later" })).toBeNull();
  });

  it("a drain moves on to the next waiting job", () => {
    expect(nextRun({ jobId: 7, drain: true }, { jobId: 7, state: "later" })).toEqual({});
  });
});

// What the import worker needs from the outside world. The `import` Edge Function wires these to a
// service-role Supabase client and TMDB (supabase/functions/_shared/import-db.ts); tests use the
// in-memory fakes in fakes.ts.
import type { CatalogDeps, Tmdb } from "@screenbuff/catalog";
import type { ImportItem, ImportList, ImportSource } from "../types.ts";

export type ImportJobRow = {
  id: number;
  userId: string;
  source: ImportSource;
  status: string;
  lists: ImportList[];
};

/** An item still waiting for the worker. titleId is set when the person picked the title by hand. */
export type PendingItem = { id: number; payload: ImportItem; titleId: number | null };

/** What applying one item did: "gone" means the item was no longer pending (or no longer exists). */
export type ApplyResult = { status: "applied" | "skipped" | "gone"; reason?: string };

export type ImportDb = {
  /** Leases the given job (or, with null, the oldest claimable one). null when there is nothing to do. */
  claim(jobId: number | null): Promise<number | null>;
  /** null when the job no longer exists (for example the account was deleted). */
  job(jobId: number): Promise<ImportJobRow | null>;
  /** Pending items with an id above `afterId`, in file order. */
  pendingItems(jobId: number, limit: number, afterId: number): Promise<PendingItem[]>;
  cachedMatch(key: string): Promise<number | null>;
  saveMatch(key: string, titleId: number): Promise<void>;
  /** A title already in the catalog with this name (or original name) and a year within one. */
  localTitle(
    media: "movie" | "tv",
    name: string,
    year: number | null,
  ): Promise<{ id: number; tmdbId: number } | null>;
  /**
   * public.apply_import_item: writes the item (log, watchlist entry, ...) for the job's owner and
   * marks it applied or skipped, all in one transaction. Throws "import_cancelled" when the job
   * was cancelled.
   */
  apply(itemId: number, titleId: number): Promise<ApplyResult>;
  /**
   * Something passing went wrong with a pending item (TMDB down, a database hiccup): it stays
   * pending for a later run, and is marked failed on its third try (public.defer_import_item).
   */
  deferItem(itemId: number, reason: string): Promise<"pending" | "failed" | "gone">;
  /** Marks a pending item unmatched or failed. */
  setItem(
    itemId: number,
    status: "unmatched" | "failed",
    fields?: { reason?: string },
  ): Promise<void>;
  /** Recounts the job; marks it done (with finished_at) when nothing is pending. */
  finishIfDone(jobId: number): Promise<"done" | "more">;
  /**
   * Ends this run's lease so the next run can pick the job up straight away, or, with
   * `delaySeconds`, not before then.
   */
  release(jobId: number, delaySeconds?: number): Promise<void>;
};

export type MatchDeps = { tmdb: Tmdb | null; db: ImportDb; catalog: CatalogDeps };

export type WorkerDeps = MatchDeps & {
  /** Milliseconds; replaceable so tests can run the clock forward. */
  clock: () => number;
};

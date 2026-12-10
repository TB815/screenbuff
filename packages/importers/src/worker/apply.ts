// One import item, start to finish: find its title (unless the person already picked one), then
// write it. The writing rules (duplicates, clamping, list limits, ...) live in SQL, in
// public.apply_import_item, so each item is written in a single transaction.
import type { MatchDeps, PendingItem } from "./deps.ts";
import { matchTitle } from "./match.ts";

/** "retry": something passing went wrong; the item stays pending for a later run. */
export type ItemOutcome =
  "applied" | "skipped" | "unmatched" | "failed" | "retry" | "gone" | "cancelled";

/**
 * A short, safe description of an error for the logs: its code or status and the first part of
 * its message. Never the whole error object, which can carry the item (a person's review, say).
 */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return typeof err === "string" ? err.slice(0, 200) : "unknown error";
  const e = err as Error & { code?: unknown; status?: unknown };
  const code = typeof e.code === "string" ? e.code : typeof e.status === "number" ? e.status : null;
  return `${e.name}${code !== null ? ` ${code}` : ""}: ${e.message.slice(0, 200)}`;
}

export async function applyItem(deps: MatchDeps, item: PendingItem): Promise<ItemOutcome> {
  const { db } = deps;

  // A passing failure: try again on a later run; after three tries the person can match the item
  // by hand or skip it.
  const later = async (reason: string): Promise<ItemOutcome> =>
    (await db.deferItem(item.id, reason)) === "failed" ? "failed" : "retry";

  let titleId = item.titleId;
  if (titleId === null) {
    try {
      titleId = await matchTitle(deps, item.payload.title);
    } catch (err) {
      console.warn(`import: matching failed (${describeError(err)})`);
      return later("tmdb_unavailable");
    }
    if (titleId === null) {
      await db.setItem(item.id, "unmatched", undefined);
      return "unmatched";
    }
  }

  try {
    return (await db.apply(item.id, titleId)).status;
  } catch (err) {
    if (err instanceof Error && err.message.includes("import_cancelled")) return "cancelled";
    console.warn(`import: writing an item failed (${describeError(err)})`);
    return later("apply_failed");
  }
}

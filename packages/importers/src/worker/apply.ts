// One import item, start to finish: find its title (unless the person already picked one), then
// write it. The writing rules (duplicates, clamping, list limits, ...) live in SQL, in
// public.apply_import_item, so each item is written in a single transaction.
import type { MatchDeps, PendingItem } from "./deps.ts";
import { matchTitle } from "./match.ts";

export type ItemOutcome = "applied" | "skipped" | "unmatched" | "failed" | "gone" | "cancelled";

export async function applyItem(deps: MatchDeps, item: PendingItem): Promise<ItemOutcome> {
  const { db } = deps;

  let titleId = item.titleId;
  if (titleId === null) {
    try {
      titleId = await matchTitle(deps, item.payload.title);
    } catch (err) {
      // TMDB trouble fails this one item; the person can match it by hand or skip it.
      console.warn("import: matching failed", err);
      await db.setItem(item.id, "failed", { reason: "tmdb_unavailable" });
      return "failed";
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
    console.warn("import: writing an item failed", err);
    await db.setItem(item.id, "failed", { reason: "apply_failed" });
    return "failed";
  }
}

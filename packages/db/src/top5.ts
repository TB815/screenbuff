import type { ScreenbuffClient } from "./client";
import type { Database } from "./database.types";

export type Top5Pick = { episodeId: number; note: string | null };
export type Top5Row = Database["public"]["Tables"]["top5_picks"]["Row"];

export type Top5Reason = "needs_review" | "wrong_show" | "duplicate" | "too_many";

export class Top5Error extends Error {
  readonly reason: Top5Reason;
  constructor(reason: Top5Reason) {
    super(`top5_${reason}`);
    this.name = "Top5Error";
    this.reason = reason;
  }
}

export const TOP5_MAX_PICKS = 5;
export const TOP5_MAX_NOTE = 140;

export type Top5Check =
  { ok: true } | { ok: false; reason: "too_many" | "duplicate" | "note_too_long" };

// Same rules as save_top5 in the database, for instant feedback.
export function validateTop5(picks: readonly Top5Pick[]): Top5Check {
  if (picks.length > TOP5_MAX_PICKS) return { ok: false, reason: "too_many" };
  const seen = new Set<number>();
  for (const pick of picks) {
    if (seen.has(pick.episodeId)) return { ok: false, reason: "duplicate" };
    seen.add(pick.episodeId);
    if (pick.note !== null && pick.note.trim().length > TOP5_MAX_NOTE) {
      return { ok: false, reason: "note_too_long" };
    }
  }
  return { ok: true };
}

/** Replaces the signed-in person's Top 5 for a show. Needs a review of the show first. */
export async function saveTop5(
  client: ScreenbuffClient,
  titleId: number,
  picks: readonly Top5Pick[],
): Promise<void> {
  const { error } = await client.rpc("save_top5", {
    p_title_id: titleId,
    p_picks: picks.map((p) => ({ episode_id: p.episodeId, note: p.note })),
  });
  if (error) {
    const reason = reasonFromMessage(error.message);
    if (reason) throw new Top5Error(reason);
    throw error;
  }
}

/** A show log's Top 5, in rank order. */
export async function getTop5(client: ScreenbuffClient, logId: number): Promise<Top5Row[]> {
  const { data, error } = await client
    .from("top5_picks")
    .select("*")
    .eq("log_id", logId)
    .order("rank");
  if (error) throw error;
  return data;
}

function reasonFromMessage(message: string): Top5Reason | null {
  if (message.includes("top5_needs_review")) return "needs_review";
  if (message.includes("top5_wrong_show")) return "wrong_show";
  if (message.includes("top5_duplicate")) return "duplicate";
  if (message.includes("top5_too_many")) return "too_many";
  return null;
}

import {
  HELD_COLUMNS,
  type HeldRow,
  type HeldText,
  kickChecks,
  readMineWithHeld,
  withMyHeldText,
} from "./checks";
import type { ScreenbuffClient } from "./client";
import { safetyErrorFrom } from "./safety";
import type { Database } from "./database.types";

export type Top5Pick = { episodeId: number; note: string | null };
/** A pick. Your own `note` shows while it waits to be checked, and `held` says so. */
export type Top5Row = Database["public"]["Tables"]["top5_picks"]["Row"] & {
  held?: HeldText | null;
};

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
    throw safetyErrorFrom(error) ?? error;
  }
  if (picks.some((p) => p.note)) kickChecks(client);
}

/**
 * The Top 5 of a show log of yours, in rank order. It fills the editor, and saving replaces every note,
 * so it throws when your waiting notes can't be read.
 */
export async function getTop5(client: ScreenbuffClient, logId: number): Promise<Top5Row[]> {
  // Read through the log, so the picks and your waiting notes come from the same moment.
  const { data, error } = await readMineWithHeld(client, (held) =>
    client
      .from("logs")
      .select(
        `picks:top5_picks(*)${held ? `, held:content_checks(${HELD_COLUMNS}, episode_id)` : ""}`,
      )
      .eq("id", logId)
      .order("rank", { referencedTable: "picks" })
      .maybeSingle(),
  );
  if (error) throw error;
  const log = data as unknown as { picks: Top5Row[]; held?: HeldRow[] } | null;
  return (log?.picks ?? []).map((pick) =>
    withMyHeldText(
      pick,
      "note",
      log?.held?.filter((h) => h.episode_id === pick.episode_id),
      "top5_note",
    ),
  );
}

function reasonFromMessage(message: string): Top5Reason | null {
  if (message.includes("top5_needs_review")) return "needs_review";
  if (message.includes("top5_wrong_show")) return "wrong_show";
  if (message.includes("top5_duplicate")) return "duplicate";
  if (message.includes("top5_too_many")) return "too_many";
  return null;
}

// The join step (/welcome/start): how old someone is and what they agree to, before anything else.
// The database decides; nothing here says what the minimum age is, and the birth date isn't kept.
import type { ScreenbuffClient } from "./client";
import { cancelAllMemberships } from "./supporter";

export interface Birth {
  /** 1 to 12. */
  month: number;
  year: number;
}

/** Whether the signed-in person still has to go through the join step. Throws when we can't tell. */
export async function needsToAgree(client: ScreenbuffClient): Promise<boolean> {
  const { data, error } = await client.rpc("needs_to_agree");
  // The app can be newer than the database for a few minutes. Then there is no join step yet.
  if (error?.code === "PGRST202") return false;
  if (error) throw error;
  return data === true;
}

/**
 * Sends someone's answers. They ticked both boxes. "too_young": their account is gone, so sign out here.
 * A membership is ended first, so nobody is charged for an account that is gone. Throws when it
 * didn't work; the account is then still there and nothing was agreed to.
 */
export async function joinScreenbuff(
  client: ScreenbuffClient,
  birth: Birth,
): Promise<"joined" | "too_young"> {
  const answer = async () => {
    const { data, error } = await client.rpc("join_agree", {
      p_month: birth.month,
      p_year: birth.year,
      p_terms: true,
      p_checks: true,
    });
    if (error) throw error;
    return data;
  };
  let result = await answer();
  if (result === "membership") {
    const cancelled = await cancelAllMemberships(client);
    if ("error" in cancelled) throw new Error("membership_not_cancelled");
    result = await answer();
  }
  if (result !== "joined" && result !== "too_young") throw new Error("join_failed");
  return result;
}

/** How long the question stays closed on a device after someone was too young. */
export const JOIN_PAUSE_MS = 24 * 60 * 60 * 1000;

/** The key each device saves the time under. */
export const JOIN_PAUSE_KEY = "screenbuff.join.closed";

/** Whether the question is still closed. `saved` is the time it was closed, as text. */
export function joinPaused(saved: string | null, now: number): boolean {
  const since = now - Number(saved || Number.NaN);
  return since >= 0 && since < JOIN_PAUSE_MS;
}

/** The page at the end for someone who can't use Screenbuff. It doesn't say why. */
export const JOIN_CLOSED_COPY = {
  title: "Sorry, you can't use Screenbuff right now",
  body: "If you were signing up, your new account and email address have been deleted.",
  mistake: "If you think this is a mistake, email us:",
};

// Which reviews are covered, and why. A review is covered when its author marked it (contains_spoilers)
// or when the automatic check did (spoiler_auto). The two stay apart: we never change the author's own
// choice, and forms and the export only know that one. The feed and title_reviews functions add the two
// up in the database; everything else asks here.
import type { ScreenbuffClient } from "./client";
import { isMissingColumn } from "./current-user";

/** The two marks of a log. spoiler_auto is missing until the database update that adds it. */
export type SpoilerMarks = { contains_spoilers: boolean; spoiler_auto?: boolean };

/** Whether a review goes behind the spoiler cover. */
export function isBlurred(log: SpoilerMarks): boolean {
  return log.contains_spoilers || (log.spoiler_auto ?? false);
}

/** Whether only we covered it, so its author gets to see why, with "Not a spoiler". */
export function autoBlurred(log: SpoilerMarks): boolean {
  return !log.contains_spoilers && (log.spoiler_auto ?? false);
}

/**
 * Runs a read that names its columns, with ours added when the database has it (`column` goes in the
 * select). Remove after piece 5 part 2 is live: the website goes live a few minutes before the
 * database update. Any other error comes back for the caller to throw.
 */
export async function readWithSpoilerAuto<
  R extends { error: { code?: string; message: string } | null },
>(read: (column: "" | ", spoiler_auto") => PromiseLike<R>): Promise<R> {
  const result = await read(", spoiler_auto");
  const { error } = result;
  return error && isMissingColumn(error) && error.message.includes("spoiler_auto")
    ? read("")
    : result;
}

/** "Not a spoiler": uncovers your own review, and we never cover those same words again. */
export async function clearAutoSpoiler(client: ScreenbuffClient, logId: number): Promise<void> {
  const { error } = await client.rpc("clear_auto_spoiler", { p_log_id: logId });
  if (error) throw error;
}

import {
  HELD_COLUMNS,
  type HeldRow,
  type HeldText,
  kickChecks,
  readMineWithHeld,
  readWithHeld,
  WAITING_STATUSES,
  withMyHeldText,
} from "./checks";
import type { ScreenbuffClient } from "./client";
import { safetyErrorFrom } from "./safety";
import { currentUserId } from "./current-user";
import type { Database } from "./database.types";

/**
 * A log. On your own, `review` has your words even while they wait to be checked, and `held` says
 * so. A review that was removed is null here, with the words only in `held` (for the form).
 */
export type Log = Database["public"]["Tables"]["logs"]["Row"] & { held?: HeldText | null };
export type TitleCard = Pick<
  Database["public"]["Tables"]["titles"]["Row"],
  "id" | "media_type" | "tmdb_id" | "name" | "slug" | "poster_path" | "release_date"
>;
/** A log joined to its title. */
export type DiaryEntry = Log & { title: TitleCard };

export type LogInput = {
  titleId: number;
  kind: "movie" | "show" | "season";
  seasonId?: number;
  watchedOn: string;
  rating: number;
  /** Leave it out when editing a log to keep its review as it is (even one that is waiting). */
  review?: string | null;
  containsSpoilers: boolean;
  isRewatch: boolean;
  liked: boolean;
  watchedThroughSeason?: number | null;
};

export const TITLE_CARD_COLUMNS = "id, media_type, tmdb_id, name, slug, poster_path, release_date";

const HELD = `, held:content_checks(${HELD_COLUMNS})`;

/** A log as read with HELD, with your own waiting review put back. */
function withHeldReview<T>(row: unknown): T {
  const { held, ...log } = row as { review: string | null; held?: HeldRow[] };
  return withMyHeldText(log, "review", held) as unknown as T;
}

/** The log just saved, with the words that were typed: the database may be holding them back. */
function saved(client: ScreenbuffClient, row: Log, review: string | null): Log {
  if (review === null) return { ...row, held: null };
  kickChecks(client);
  if (row.review !== null) return { ...row, held: null };
  return { ...row, review, held: { state: "checking", text: review, needsSupport: false } };
}

/**
 * Saves a log. With `existingLogId` it edits that log (only the columns the database lets
 * you change); without it, it adds a new log for the signed-in person.
 */
export async function saveLog(
  client: ScreenbuffClient,
  input: LogInput,
  existingLogId?: number,
): Promise<Log> {
  const editable = {
    watched_on: input.watchedOn,
    rating: input.rating,
    review: input.review,
    contains_spoilers: input.containsSpoilers,
    is_rewatch: input.isRewatch,
    liked: input.liked,
    watched_through_season: input.watchedThroughSeason ?? null,
  };
  if (existingLogId !== undefined) {
    if (input.review === undefined) {
      // Nothing new to check: read back what is there, including words that are still waiting.
      // The log form can open again from this, so it is a form's read.
      const { data, error } = await readMineWithHeld(client, (held) =>
        client
          .from("logs")
          .update(editable)
          .eq("id", existingLogId)
          .select(`*${held ? HELD : ""}`)
          .single(),
      );
      if (error) throw safetyErrorFrom(error) ?? error;
      return withHeldReview<Log>(data);
    }
    const { data, error } = await client
      .from("logs")
      .update(editable)
      .eq("id", existingLogId)
      .select("*")
      .single();
    if (error) throw safetyErrorFrom(error) ?? error;
    return saved(client, data as unknown as Log, input.review);
  }
  const userId = await currentUserId(client);
  const { data, error } = await client
    .from("logs")
    .insert({
      user_id: userId,
      title_id: input.titleId,
      season_id: input.seasonId ?? null,
      kind: input.kind,
      ...editable,
    })
    .select("*")
    .single();
  if (error) throw safetyErrorFrom(error) ?? error;
  return saved(client, data as unknown as Log, input.review ?? null);
}

export async function deleteLog(client: ScreenbuffClient, logId: number): Promise<void> {
  const { error } = await client.from("logs").delete().eq("id", logId);
  if (error) throw error;
}

/** The signed-in person's logs for a title, newest first. */
export async function getMyLogsForTitle(client: ScreenbuffClient, titleId: number): Promise<Log[]> {
  const userId = await currentUserId(client);
  const { data, error } = await readWithHeld(true, (held) =>
    client
      .from("logs")
      .select(`*${held ? HELD : ""}`)
      .eq("user_id", userId)
      .eq("title_id", titleId)
      .order("watched_on", { ascending: false })
      .order("created_at", { ascending: false }),
  );
  if (error) throw error;
  return (data as unknown[]).map((row) => withHeldReview<Log>(row));
}

/** Where the next diary page starts: the last entry of the page before. */
export type DiaryCursor = { watchedOn: string; id: number };

/**
 * A person's diary: logs joined to their titles, newest watched first (same-day logs newest
 * added first). Pass the last entry of a page as `before` to get the next page; the cursor
 * holds the id too, so logs that share a day are never skipped or repeated across pages.
 */
export async function getDiary(
  client: ScreenbuffClient,
  userId: string,
  options: { before?: DiaryCursor; limit?: number } = {},
): Promise<DiaryEntry[]> {
  const { data, error } = await readWithHeld(client, (held) => {
    const query = client
      .from("logs")
      .select(`*, title:titles!inner(${TITLE_CARD_COLUMNS})${held ? HELD : ""}`)
      .eq("user_id", userId)
      .order("watched_on", { ascending: false })
      .order("id", { ascending: false })
      .limit(options.limit ?? 50);
    if (!options.before) return query;
    const { watchedOn, id } = options.before;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(watchedOn) || !Number.isInteger(id)) {
      throw new Error("invalid_diary_cursor");
    }
    return query.or(`watched_on.lt.${watchedOn},and(watched_on.eq.${watchedOn},id.lt.${id})`);
  });
  if (error) throw error;
  return (data as unknown[]).map((row) => withHeldReview<DiaryEntry>(row));
}

/** A person's latest reviews (logs with text), newest watched first. Yours include waiting ones. */
export async function getRecentReviews(
  client: ScreenbuffClient,
  userId: string,
  limit = 6,
): Promise<DiaryEntry[]> {
  const { data, error } = await readWithHeld(client, (held) => {
    const query = client
      .from("logs")
      .select(`*, title:titles!inner(${TITLE_CARD_COLUMNS})${held ? HELD : ""}`)
      .eq("user_id", userId)
      .order("watched_on", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (!held) return query.not("review", "is", null);
    return query
      .eq("held.kind", "review")
      .in("held.status", WAITING_STATUSES)
      .or("review.not.is.null,held.not.is.null");
  });
  if (error) throw error;
  return (data as unknown[]).map((row) => withHeldReview<DiaryEntry>(row));
}

export async function likeReview(client: ScreenbuffClient, logId: number): Promise<void> {
  const userId = await currentUserId(client);
  const { error } = await client
    .from("review_likes")
    .upsert({ user_id: userId, log_id: logId }, { ignoreDuplicates: true });
  if (error) throw error;
}

export async function unlikeReview(client: ScreenbuffClient, logId: number): Promise<void> {
  const userId = await currentUserId(client);
  const { error } = await client
    .from("review_likes")
    .delete()
    .eq("log_id", logId)
    .eq("user_id", userId);
  if (error) throw error;
}

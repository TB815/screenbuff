import type { ScreenbuffClient } from "./client";
import type { Database } from "./database.types";

export type Log = Database["public"]["Tables"]["logs"]["Row"];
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
  review: string | null;
  containsSpoilers: boolean;
  isRewatch: boolean;
  liked: boolean;
  watchedThroughSeason?: number | null;
};

export const TITLE_CARD_COLUMNS = "id, media_type, tmdb_id, name, slug, poster_path, release_date";

async function currentUserId(client: ScreenbuffClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("not_authenticated");
  return data.user.id;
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
    const { data, error } = await client
      .from("logs")
      .update(editable)
      .eq("id", existingLogId)
      .select("*")
      .single();
    if (error) throw error;
    return data;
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
  if (error) throw error;
  return data;
}

export async function deleteLog(client: ScreenbuffClient, logId: number): Promise<void> {
  const { error } = await client.from("logs").delete().eq("id", logId);
  if (error) throw error;
}

/** The signed-in person's logs for a title, newest first. */
export async function getMyLogsForTitle(client: ScreenbuffClient, titleId: number): Promise<Log[]> {
  const userId = await currentUserId(client);
  const { data, error } = await client
    .from("logs")
    .select("*")
    .eq("user_id", userId)
    .eq("title_id", titleId)
    .order("watched_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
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
  let query = client
    .from("logs")
    .select(`*, title:titles!inner(${TITLE_CARD_COLUMNS})`)
    .eq("user_id", userId)
    .order("watched_on", { ascending: false })
    .order("id", { ascending: false })
    .limit(options.limit ?? 50);
  if (options.before) {
    const { watchedOn, id } = options.before;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(watchedOn) || !Number.isInteger(id)) {
      throw new Error("invalid_diary_cursor");
    }
    query = query.or(`watched_on.lt.${watchedOn},and(watched_on.eq.${watchedOn},id.lt.${id})`);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data as unknown as DiaryEntry[];
}

/** A person's latest reviews (logs with text), newest watched first. */
export async function getRecentReviews(
  client: ScreenbuffClient,
  userId: string,
  limit = 6,
): Promise<DiaryEntry[]> {
  const { data, error } = await client
    .from("logs")
    .select(`*, title:titles!inner(${TITLE_CARD_COLUMNS})`)
    .eq("user_id", userId)
    .not("review", "is", null)
    .order("watched_on", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data as unknown as DiaryEntry[];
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

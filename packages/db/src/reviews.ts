// One review on its own page (/review/{log id}).
import { HELD_COLUMNS, type HeldRow, type HeldText, readWithHeld, withMyHeldText } from "./checks";
import type { ScreenbuffClient } from "./client";
import {
  AUTHOR_COLUMNS,
  currentUserIdOrNull,
  isMissingColumn,
  USER_ROW_COLUMNS,
  type UserRow,
} from "./current-user";
import { TITLE_CARD_COLUMNS, type TitleCard } from "./logs";
import { autoBlurred, isBlurred, readWithSpoilerAuto, type SpoilerMarks } from "./spoilers";

export type ReviewDetail = {
  logId: number;
  author: UserRow;
  title: TitleCard;
  /** Set when the review is of one season. */
  season: { season_number: number; name: string | null } | null;
  rating: number | null;
  review: string;
  /** Set on your own review while others can't see it. Nobody can like or comment on it yet. */
  held: HeldText | null;
  /** Covered, whether its author marked it or we did. */
  containsSpoilers: boolean;
  /** Only we covered it: its author gets to see why, with "Not a spoiler". */
  autoBlurred: boolean;
  watchedOn: string;
  source: string;
  likeCount: number;
  likedByMe: boolean;
};

/** The log id from a review link's last part, or null if it isn't one. */
export function parseReviewParam(param: string): number | null {
  return /^[1-9]\d{0,14}$/.test(param) ? Number(param) : null;
}

/**
 * A copy without the review's text when it has spoilers, for handing to a page: anything a page
 * is given ends up in its HTML, even behind the cover. The text is fetched when it's uncovered.
 */
export function withoutSpoilers<T extends { containsSpoilers: boolean; review: string | null }>(
  item: T,
): T {
  return item.containsSpoilers && item.review ? { ...item, review: "" } : item;
}

/** The words of a review whose cover was just pressed (see withoutSpoilers). */
export async function getReviewText(client: ScreenbuffClient, logId: number): Promise<string> {
  const review = await getReview(client, logId);
  return review?.review ?? "This review isn't here anymore.";
}

/**
 * One review, or null when the log doesn't exist, has no review, or isn't yours to see. Your own
 * shows while it waits to be checked; one that was removed isn't there.
 */
export async function getReview(
  client: ScreenbuffClient,
  logId: number,
): Promise<ReviewDetail | null> {
  const read = (authorColumns: string) =>
    readWithHeld(client, (held) =>
      readWithSpoilerAuto((spoilerAuto) =>
        client
          .from("logs")
          .select(
            `id, rating, review, contains_spoilers${spoilerAuto}, watched_on, source,
       author:profiles!logs_user_id_fkey!inner(${authorColumns}),
       title:titles!inner(${TITLE_CARD_COLUMNS}),
       season:seasons(season_number, name)${held ? `, held:content_checks(${HELD_COLUMNS})` : ""}`,
          )
          .eq("id", logId)
          .maybeSingle(),
      ),
    );
  let result = await read(AUTHOR_COLUMNS);
  // Remove after piece 9 is live: the website goes live a few minutes before the database update
  // that adds the supporter column.
  if (result.error && isMissingColumn(result.error)) result = await read(USER_ROW_COLUMNS);
  const { data, error } = result;
  if (error) throw error;
  if (!data) return null;
  const { held, ...log } = data as unknown as SpoilerMarks & {
    id: number;
    rating: number | null;
    review: string | null;
    held?: HeldRow[];
    watched_on: string;
    source: string;
    author: UserRow;
    title: TitleCard;
    season: ReviewDetail["season"];
  };
  const row = withMyHeldText(log, "review", held);
  if (row.review === null) return null;

  const me = await currentUserIdOrNull(client);
  const [likes, mine] = await Promise.all([
    client.rpc("review_like_count", { p_log_id: logId }),
    me
      ? client
          .from("review_likes")
          .select("log_id")
          .eq("log_id", logId)
          .eq("user_id", me)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (likes.error) throw likes.error;
  if (mine.error) throw mine.error;

  return {
    logId: row.id,
    author: row.author,
    title: row.title,
    season: row.season,
    rating: row.rating,
    review: row.review,
    held: row.held,
    containsSpoilers: isBlurred(row),
    autoBlurred: autoBlurred(row),
    watchedOn: row.watched_on,
    source: row.source,
    likeCount: likes.data,
    likedByMe: mine.data !== null,
  };
}

import { titlePath } from "@screenbuff/catalog";
import type { ScreenbuffClient } from "./client";
import { isIsoTimestamp, type UserRow } from "./current-user";
import { listPath } from "./list-path";
import type { TitleCard } from "./logs";
import { supporterIds } from "./supporter-badges";

export type FeedKind = "logged" | "reviewed" | "ranked" | "listed";

/** One thing someone you follow did. Which fields are set depends on `kind`. */
export type FeedItem = {
  kind: FeedKind;
  at: string;
  /** Unique within the feed; the paging cursor uses it. */
  key: string;
  actor: UserRow;
  /** logged, reviewed and ranked: the title and the person's rating of it. */
  title: Pick<TitleCard, "id" | "media_type" | "tmdb_id" | "name" | "poster_path"> | null;
  rating: number | null;
  review: string | null;
  containsSpoilers: boolean;
  logId: number | null;
  /** listed: the new list. */
  listId: number | null;
  listName: string | null;
  listCount: number | null;
};

export const FEED_PAGE_SIZE = 20;

/** Where tapping an item's title goes: the review, the list, or the title itself. */
export function feedHref(item: FeedItem): string {
  if (item.kind === "listed") return listPath(item.listId ?? 0, item.listName ?? "");
  if (item.kind === "reviewed") return `/review/${item.logId}`;
  if (!item.title) return "/home"; // never: logged and ranked items always have a title
  const { media_type, tmdb_id, name } = item.title;
  return titlePath({ media_type: media_type as "movie" | "tv", tmdb_id, name });
}

export type FeedCursor = { at: string; key: string };

/**
 * What the people you follow have been up to, newest first. Pass the last item of a page as
 * `before` to get the next one.
 */
export async function getFeed(
  client: ScreenbuffClient,
  options: { before?: FeedCursor; limit?: number } = {},
): Promise<FeedItem[]> {
  if (options.before && !isIsoTimestamp(options.before.at)) throw new Error("invalid_feed_cursor");
  const { data, error } = await client.rpc("feed", {
    p_before_at: options.before?.at,
    p_before_key: options.before?.key,
    p_limit: options.limit ?? FEED_PAGE_SIZE,
  });
  if (error) throw error;
  const supporters = await supporterIds(
    client,
    data.map((r) => r.actor_id),
  );
  return data.map((r) => ({
    kind: r.kind as FeedKind,
    at: r.at,
    key: r.key,
    actor: {
      id: r.actor_id,
      username: r.username,
      display_name: r.display_name,
      avatar_url: r.avatar_url,
      supporter: supporters.has(r.actor_id),
    },
    title:
      r.title_id === null
        ? null
        : {
            id: r.title_id,
            media_type: r.media_type as TitleCard["media_type"],
            tmdb_id: r.tmdb_id,
            name: r.title_name,
            poster_path: r.poster_path,
          },
    rating: r.rating,
    review: r.review,
    containsSpoilers: r.contains_spoilers ?? false,
    logId: r.log_id,
    listId: r.list_id,
    listName: r.list_name,
    listCount: r.list_count,
  }));
}

import type { ScreenbuffClient } from "./client";
import { currentUserId, isIsoTimestamp } from "./current-user";
import { TITLE_CARD_COLUMNS, type TitleCard } from "./logs";

export type WatchlistCard = TitleCard & { addedAt: string };
/** Where the next watchlist page starts: the last card of the page before. */
export type WatchlistCursor = { addedAt: string; titleId: number };

/** Adds a title to the signed-in person's watchlist. Adding it twice is fine. */
export async function addToWatchlist(client: ScreenbuffClient, titleId: number): Promise<void> {
  const me = await currentUserId(client);
  const { error } = await client
    .from("watchlist")
    .upsert({ user_id: me, title_id: titleId }, { ignoreDuplicates: true });
  if (error) throw error;
}

export async function removeFromWatchlist(
  client: ScreenbuffClient,
  titleId: number,
): Promise<void> {
  const me = await currentUserId(client);
  const { error } = await client
    .from("watchlist")
    .delete()
    .eq("user_id", me)
    .eq("title_id", titleId);
  if (error) throw error;
}

export async function isOnWatchlist(client: ScreenbuffClient, titleId: number): Promise<boolean> {
  const me = await currentUserId(client);
  const { data, error } = await client
    .from("watchlist")
    .select("title_id")
    .eq("user_id", me)
    .eq("title_id", titleId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

/**
 * A person's watchlist, most recently added first. Pass the last card of a page as `before` to
 * get the next page (the cursor holds the title id too, so titles added in the same instant are
 * never skipped or repeated).
 */
export async function getWatchlist(
  client: ScreenbuffClient,
  userId: string,
  options: { before?: WatchlistCursor; limit?: number } = {},
): Promise<WatchlistCard[]> {
  let query = client
    .from("watchlist")
    .select(`added_at, title:titles!inner(${TITLE_CARD_COLUMNS})`)
    .eq("user_id", userId)
    .order("added_at", { ascending: false })
    .order("title_id", { ascending: false })
    .limit(options.limit ?? 50);
  if (options.before) {
    const { addedAt, titleId } = options.before;
    if (!isIsoTimestamp(addedAt) || !Number.isInteger(titleId)) {
      throw new Error("invalid_watchlist_cursor");
    }
    // Quoted, so the colons and plus sign in a timestamp are read as part of the value.
    query = query.or(
      `added_at.lt."${addedAt}",and(added_at.eq."${addedAt}",title_id.lt.${titleId})`,
    );
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data as unknown as { added_at: string; title: TitleCard }[]).map((row) => ({
    ...row.title,
    addedAt: row.added_at,
  }));
}

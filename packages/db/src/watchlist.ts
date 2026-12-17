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
 * Your own watchlist, narrowed to titles streaming on one of your services (newest first, same
 * cursor as the plain list). Who it is for comes from the sign-in, not from a user id.
 */
async function getWatchlistOnMyServices(
  client: ScreenbuffClient,
  options: { before?: WatchlistCursor; limit?: number },
): Promise<WatchlistCard[]> {
  const { before, limit } = options;
  if (before && (!isIsoTimestamp(before.addedAt) || !Number.isInteger(before.titleId))) {
    throw new Error("invalid_watchlist_cursor");
  }
  const { data, error } = await client.rpc("get_watchlist_on_my_services", {
    p_limit: limit ?? 50,
    ...(before ? { p_before_added_at: before.addedAt, p_before_title: before.titleId } : {}),
  });
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.title_id);
  const { data: titles, error: titlesError } = await client
    .from("titles")
    .select(TITLE_CARD_COLUMNS)
    .in("id", ids);
  if (titlesError) throw titlesError;
  const byId = new Map((titles as unknown as TitleCard[]).map((t) => [t.id, t]));
  return rows.flatMap((r) => {
    const title = byId.get(r.title_id);
    return title ? [{ ...title, addedAt: r.added_at }] : [];
  });
}

/**
 * A person's watchlist, most recently added first. Pass the last card of a page as `before` to
 * get the next page (the cursor holds the title id too, so titles added in the same instant are
 * never skipped or repeated).
 */
export async function getWatchlist(
  client: ScreenbuffClient,
  userId: string,
  options: { before?: WatchlistCursor; limit?: number; onMyServices?: boolean } = {},
): Promise<WatchlistCard[]> {
  if (options.onMyServices) return getWatchlistOnMyServices(client, options);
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

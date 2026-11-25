import type { ScreenbuffClient } from "./client";
import { TITLE_CARD_COLUMNS, type TitleCard } from "./logs";

/** Replaces the signed-in person's Five Favorites for movies or TV, in order. */
export async function saveFavorites(
  client: ScreenbuffClient,
  mediaType: "movie" | "tv",
  titleIds: readonly number[],
): Promise<void> {
  const { error } = await client.rpc("save_favorites", {
    p_media_type: mediaType,
    p_title_ids: [...titleIds],
  });
  if (error) throw error;
}

export async function getFavorites(
  client: ScreenbuffClient,
  userId: string,
): Promise<{ movie: TitleCard[]; tv: TitleCard[] }> {
  const { data, error } = await client
    .from("favorites")
    .select(`media_type, position, title:titles!inner(${TITLE_CARD_COLUMNS})`)
    .eq("user_id", userId)
    .order("position");
  if (error) throw error;
  const out: { movie: TitleCard[]; tv: TitleCard[] } = { movie: [], tv: [] };
  for (const row of data as unknown as { media_type: string; title: TitleCard }[]) {
    if (row.media_type === "movie") out.movie.push(row.title);
    else if (row.media_type === "tv") out.tv.push(row.title);
  }
  return out;
}

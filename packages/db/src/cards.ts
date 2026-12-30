// What the share-card images (/card/...) load. Every query runs as the viewer, so RLS and
// can_see_user decide what comes back: anything hidden looks exactly like anything missing.
import type { ScreenbuffClient } from "./client";
import { USER_ROW_COLUMNS, type UserRow } from "./current-user";
import { TITLE_CARD_COLUMNS, type TitleCard } from "./logs";
import { isBlurred, readWithSpoilerAuto, type SpoilerMarks } from "./spoilers";

export type LogCard = {
  logId: number;
  kind: "movie" | "show" | "season";
  author: UserRow;
  title: TitleCard;
  season: { season_number: number; name: string | null } | null;
  rating: number | null;
  /** Null when there's no review, or a moderator removed its text. */
  review: string | null;
  /** Covered, whether its author marked it or we did. */
  containsSpoilers: boolean;
};

/**
 * One log for a review or Top 5 card, or null when it doesn't exist or isn't the viewer's to see.
 * Unlike getReview it keeps logs without review text, so a removed review still gets a
 * rating-only card.
 */
export async function getLogCard(client: ScreenbuffClient, logId: number): Promise<LogCard | null> {
  const { data, error } = await readWithSpoilerAuto((spoilerAuto) =>
    client
      .from("logs")
      .select(
        `id, kind, rating, review, contains_spoilers${spoilerAuto},
       author:profiles!logs_user_id_fkey!inner(${USER_ROW_COLUMNS}),
       title:titles!inner(${TITLE_CARD_COLUMNS}),
       season:seasons(season_number, name)`,
      )
      .eq("id", logId)
      .maybeSingle(),
  );
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as SpoilerMarks & {
    id: number;
    kind: LogCard["kind"];
    rating: number | null;
    review: string | null;
    author: UserRow;
    title: TitleCard;
    season: LogCard["season"];
  };
  return {
    logId: row.id,
    kind: row.kind,
    author: row.author,
    title: row.title,
    season: row.season,
    rating: row.rating,
    review: row.review,
    containsSpoilers: isBlurred(row),
  };
}

export type Top5CardPick = {
  rank: number;
  seasonNumber: number;
  episodeNumber: number;
  name: string | null;
};

/** A show log's Top 5 with each episode's numbers and name, in rank order. */
export async function getTop5Episodes(
  client: ScreenbuffClient,
  logId: number,
): Promise<Top5CardPick[]> {
  const { data, error } = await client
    .from("top5_picks")
    .select("rank, episode:episodes!inner(season_number, episode_number, name)")
    .eq("log_id", logId)
    .order("rank");
  if (error) throw error;
  return (
    data as unknown as {
      rank: number;
      episode: { season_number: number; episode_number: number; name: string | null };
    }[]
  ).map((row) => ({
    rank: row.rank,
    seasonNumber: row.episode.season_number,
    episodeNumber: row.episode.episode_number,
    name: row.episode.name,
  }));
}

/** Someone's username by id, or null when they have none (or can't be found). */
export async function getUsernameById(
  client: ScreenbuffClient,
  userId: string,
): Promise<string | null> {
  const { data, error } = await client
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.username ?? null;
}

import type { ScreenbuffClient } from "./client";

export type CountedName = { name: string; count: number };
export type CountedPerson = { id: number; name: string; count: number };

/** What `profile_stats` returns for one person, for all time or one year. */
export type ProfileStats = {
  films: number;
  shows: number;
  episodes: number;
  minutes: { movies: number; tv: number };
  /** Ten counts, for 0.5 through 5.0 stars. */
  ratings: number[];
  genres: CountedName[];
  actors: CountedPerson[];
  directors: CountedPerson[];
  /** Twelve counts, January first. Null when looking at all time. */
  months: number[] | null;
  /** Years that have logs, newest first. */
  years: number[];
};

/** 0 → "0h", 59 → "<1h", 24720 → "412h", 1234567 → "20,576h". */
export function formatHours(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0h";
  const hours = Math.floor(minutes / 60);
  if (hours < 1) return "<1h";
  return `${hours.toLocaleString("en-US")}h`;
}

/** The ten counts for the rating histogram, always exactly ten. */
export function ratingBuckets(stats: ProfileStats): number[] {
  return Array.from({ length: 10 }, (_, i) => stats.ratings[i] ?? 0);
}

export type BarItem = { label: string; value: number };

export function genreBars(stats: ProfileStats): BarItem[] {
  return stats.genres.map((g) => ({ label: g.name, value: g.count }));
}

/** Hours watched, movies against TV. Rounded up, so a light watcher never sees 0 next to "<1h". */
export function movieTvBars(stats: ProfileStats): BarItem[] {
  return [
    { label: "Movies", value: Math.ceil(stats.minutes.movies / 60) },
    { label: "TV", value: Math.ceil(stats.minutes.tv / 60) },
  ];
}

/** A person's stats, or null when the profile is missing or hidden from the viewer. */
export async function getProfileStats(
  client: ScreenbuffClient,
  username: string,
  year?: number,
): Promise<ProfileStats | null> {
  const args =
    year === undefined ? { p_username: username } : { p_username: username, p_year: year };
  const { data, error } = await client.rpc("profile_stats", args);
  if (error) {
    if (error.code === "42501") return null;
    throw error;
  }
  return data as unknown as ProfileStats;
}

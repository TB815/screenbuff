// The logic behind first-time setup ("Pick a few favorites", then "Which services do you
// have?"), shared by the web (app/welcome/*) and the app (app/welcome/*). Only the layout differs.
import { ensureTitle, type SearchResult } from "./catalog";
import type { ScreenbuffClient } from "./client";
import { saveFavorites } from "./favorites";
import { completeOnboarding, setStreamingServices } from "./onboarding";
import type { TitleCard } from "./logs";

export const FAVORITES_PER_TYPE = 5;

export type FavoritePick = {
  mediaType: "movie" | "tv";
  tmdbId: number;
  /** Our id for the title; search results only have TMDB's until they're saved. */
  titleId?: number;
  name: string;
  posterPath: string | null;
};

export const sameFavorite = (a: FavoritePick, b: { mediaType: string; tmdbId: number }) =>
  a.mediaType === b.mediaType && a.tmdbId === b.tmdbId;

/** A search result as a pick. */
export function favoriteFromResult(r: SearchResult): FavoritePick {
  return {
    mediaType: r.media_type === "tv" ? "tv" : "movie",
    tmdbId: r.tmdb_id,
    name: r.name,
    posterPath: r.image_path,
  };
}

/** Saved favorites (getFavorites) as picks, so editing starts from what you picked before. */
export function favoritesFromSaved(saved: { movie: TitleCard[]; tv: TitleCard[] }): FavoritePick[] {
  return [...saved.movie, ...saved.tv].map((t) => ({
    mediaType: t.media_type === "tv" ? "tv" : "movie",
    tmdbId: t.tmdb_id,
    titleId: t.id,
    name: t.name,
    posterPath: t.poster_path,
  }));
}

/**
 * Tapping a title: picks it, or un-picks it if it was picked. A sixth movie (or show) isn't
 * added, and `notice` says why.
 */
export function toggleFavorite(
  picks: readonly FavoritePick[],
  pick: FavoritePick,
): { picks: FavoritePick[]; notice?: string } {
  if (picks.some((p) => sameFavorite(p, pick))) {
    return { picks: picks.filter((p) => !sameFavorite(p, pick)) };
  }
  if (picks.filter((p) => p.mediaType === pick.mediaType).length >= FAVORITES_PER_TYPE) {
    return {
      picks: [...picks],
      notice:
        pick.mediaType === "tv" ? "You can pick up to 5 shows." : "You can pick up to 5 movies.",
    };
  }
  return { picks: [...picks, pick] };
}

/** "Movies 1 of 5 · Shows 0 of 5" under the search. */
export function favoritesCountLabel(picks: readonly FavoritePick[]): string {
  const movies = picks.filter((p) => p.mediaType === "movie").length;
  return `Movies ${movies} of ${FAVORITES_PER_TYPE} · Shows ${picks.length - movies} of ${FAVORITES_PER_TYPE}`;
}

/**
 * Saves the picks as your Five Favorites, in the order picked: first making sure each searched
 * title is stored (so it has our id), then replacing the movie and show lists.
 */
export async function savePickedFavorites(
  client: ScreenbuffClient,
  picks: readonly FavoritePick[],
): Promise<void> {
  const ids = await Promise.all(
    picks.map(async (pick) => {
      if (pick.titleId !== undefined) return pick.titleId;
      const result = await ensureTitle(client, pick.mediaType, pick.tmdbId);
      if (result.status !== "ok") throw new Error(`ensure_${result.status}`);
      return result.title_id;
    }),
  );
  const of = (type: "movie" | "tv") => ids.filter((_, i) => picks[i]!.mediaType === type);
  await saveFavorites(client, "movie", of("movie"));
  await saveFavorites(client, "tv", of("tv"));
}

/** Toggling a streaming service chip. */
export function toggleService(picked: readonly number[], id: number): number[] {
  return picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
}

/**
 * The last setup step. "Done" saves the services you picked (`services`); "Skip for now"
 * passes null. Either way setup is then marked finished, so the gate stops sending you here.
 * `completedNow` is true only if you weren't set up before (`alreadyOnboarded`), so the
 * onboarding_completed event is sent once per person, not every time "Done" is pressed.
 */
export async function finishSetup(
  client: ScreenbuffClient,
  services: readonly number[] | null,
  alreadyOnboarded: boolean,
): Promise<{ completedNow: boolean }> {
  if (services) await setStreamingServices(client, services);
  await completeOnboarding(client);
  return { completedNow: !alreadyOnboarded };
}

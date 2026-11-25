// Loading title and person pages, shared by the web (apps/web/lib/loaders.ts) and the app.
import { parseTitleParam } from "@screenbuff/catalog";
import {
  ensurePerson,
  ensureTitle,
  getPerson,
  getTitle,
  type PersonPage,
  type TitleDetail,
} from "./catalog";
import type { ScreenbuffClient } from "./client";

export type Loaded<T> =
  { status: "ok"; data: T } | { status: "not_found" } | { status: "unavailable" };

/** A link segment as typed ("am%C3%A9lie" → "amélie"); a broken escape is left as it is. */
export function decodeParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}

/**
 * Read our copy first. When it's missing, or only a stub from search (no details yet), ask the
 * catalog function to fetch it from TMDB, then read again. If TMDB can't be reached but we have
 * a stub, the stub is shown rather than an error. Only the id in "{tmdbId}-{slug}" matters, so a
 * wrong name after it still loads. Any other failure (usually no connection) is "unavailable",
 * so the page can offer "Try again".
 */
export async function loadCatalogItem<T extends { details_synced_at: string | null }>(
  param: string | string[] | undefined,
  read: (tmdbId: number) => Promise<T | null>,
  ensure: (tmdbId: number) => Promise<{ status: "ok" | "not_found" | "unavailable" }>,
): Promise<Loaded<T>> {
  const parsed = typeof param === "string" ? parseTitleParam(decodeParam(param)) : null;
  if (!parsed) return { status: "not_found" };
  try {
    let row = await read(parsed.tmdbId);
    if (!row || !row.details_synced_at) {
      const result = await ensure(parsed.tmdbId).catch(() => ({ status: "unavailable" as const }));
      if (result.status === "not_found") return { status: "not_found" };
      if (result.status === "ok") row = (await read(parsed.tmdbId)) ?? row;
    }
    if (!row) return { status: "unavailable" };
    return { status: "ok", data: row };
  } catch {
    return { status: "unavailable" };
  }
}

/** Which of these titles a person has logged (any log counts as seen). */
export async function loadSeenTitleIds(
  client: ScreenbuffClient,
  userId: string,
  titleIds: number[],
): Promise<number[]> {
  if (titleIds.length === 0) return [];
  const { data, error } = await client
    .from("logs")
    .select("title_id")
    .eq("user_id", userId)
    .in("title_id", titleIds);
  if (error) throw error;
  return [...new Set(data.map((row) => row.title_id))];
}

/** A movie or show page's title, from its "{tmdbId}-{slug}" link segment. */
export function loadTitle(
  client: ScreenbuffClient,
  mediaType: "movie" | "tv",
  param: string | string[] | undefined,
): Promise<Loaded<TitleDetail>> {
  return loadCatalogItem(
    param,
    (id) => getTitle(client, mediaType, id),
    (id) => ensureTitle(client, mediaType, id),
  );
}

/** A person page's person, from its "{tmdbId}-{slug}" link segment. */
export function loadPerson(
  client: ScreenbuffClient,
  param: string | string[] | undefined,
): Promise<Loaded<PersonPage>> {
  return loadCatalogItem(
    param,
    (id) => getPerson(client, id),
    (id) => ensurePerson(client, id),
  );
}

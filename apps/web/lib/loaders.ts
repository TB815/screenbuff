import "server-only";
// Server-side page loaders (they read the visitor's cookies through the server Supabase client).
import { parseTitleParam } from "@screenbuff/catalog";
import {
  ensurePerson,
  ensureTitle,
  getPerson,
  getMyProfile,
  getTitle,
  type PersonPage,
  type Profile,
  type TitleDetail,
} from "@screenbuff/db";
import { cache } from "react";
import { createClient } from "./supabase/server";

export type Loaded<T> =
  { status: "ok"; data: T } | { status: "not_found" } | { status: "unavailable" };

/** A URL segment as typed ("am%C3%A9lie" → "amélie"); a broken escape is left as it is. */
export function decodeParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}

/**
 * Shared flow for title and person pages: read our copy first. When it's missing, or only a stub
 * from search (no details yet), ask the catalog function to fetch it from TMDB, then read again.
 * If TMDB can't be reached but we have a stub, the stub is shown rather than an error.
 */
async function load<T extends { details_synced_at: string | null }>(
  param: string,
  read: (tmdbId: number) => Promise<T | null>,
  ensure: (tmdbId: number) => Promise<{ status: "ok" | "not_found" | "unavailable" }>,
): Promise<Loaded<T>> {
  const parsed = parseTitleParam(decodeParam(param));
  if (!parsed) return { status: "not_found" };
  let row = await read(parsed.tmdbId);
  if (!row || !row.details_synced_at) {
    const result = await ensure(parsed.tmdbId).catch(() => ({ status: "unavailable" as const }));
    if (result.status === "not_found") return { status: "not_found" };
    if (result.status === "ok") row = (await read(parsed.tmdbId)) ?? row;
  }
  if (!row) return { status: "unavailable" };
  return { status: "ok", data: row };
}

/** Cached per request, so generateMetadata and the page share one lookup. */
export const loadTitle = cache(
  async (mediaType: "movie" | "tv", param: string): Promise<Loaded<TitleDetail>> => {
    const client = await createClient();
    return load(
      param,
      (id) => getTitle(client, mediaType, id),
      (id) => ensureTitle(client, mediaType, id),
    );
  },
);

export const loadPerson = cache(async (param: string): Promise<Loaded<PersonPage>> => {
  const client = await createClient();
  return load(
    param,
    (id) => getPerson(client, id),
    (id) => ensurePerson(client, id),
  );
});

/** Which of these titles the signed-in person has logged (any log counts as seen). */
export async function loadSeenTitleIds(userId: string, titleIds: number[]): Promise<number[]> {
  if (titleIds.length === 0) return [];
  const client = await createClient();
  const { data, error } = await client
    .from("logs")
    .select("title_id")
    .eq("user_id", userId)
    .in("title_id", titleIds);
  if (error) throw error;
  return [...new Set(data.map((row) => row.title_id))];
}

/**
 * The signed-in person's profile, or null when signed out. Cached per request, so the layout's
 * nav bar and the page share one lookup. Throws when we can't tell (see getMyProfile).
 */
export const loadViewer = cache(async (): Promise<Profile | null> =>
  getMyProfile(await createClient()),
);

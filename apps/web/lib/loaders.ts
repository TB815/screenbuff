import "server-only";
// Server-side page loaders (they read the visitor's cookies through the server Supabase client).
// The loading itself is shared with the app (@screenbuff/db load.ts); these add per-request
// caching, so generateMetadata and the page share one lookup.
import {
  getMyProfile,
  getOpenCount,
  isStaff,
  type LegalLink,
  listLegalPages,
  loadPerson as loadPersonShared,
  loadSeenTitleIds as loadSeenTitleIdsShared,
  loadTitle as loadTitleShared,
  type Loaded,
  type PersonPage,
  type Profile,
  type TitleDetail,
  unreadNotificationCount,
} from "@screenbuff/db";
import { cache } from "react";
import { createClient } from "./supabase/server";

export { decodeParam, type Loaded } from "@screenbuff/db";

/** Cached per request, so generateMetadata and the page share one lookup. */
export const loadTitle = cache(
  async (mediaType: "movie" | "tv", param: string): Promise<Loaded<TitleDetail>> =>
    loadTitleShared(await createClient(), mediaType, param),
);

export const loadPerson = cache(async (param: string): Promise<Loaded<PersonPage>> =>
  loadPersonShared(await createClient(), param),
);

/** Which of these titles the signed-in person has logged (any log counts as seen). */
export async function loadSeenTitleIds(userId: string, titleIds: number[]): Promise<number[]> {
  return loadSeenTitleIdsShared(await createClient(), userId, titleIds);
}

/**
 * The signed-in person's profile, or null when signed out. Cached per request, so the layout's
 * nav bar and the page share one lookup. Throws when we can't tell (see getMyProfile).
 */
export const loadViewer = cache(async (): Promise<Profile | null> =>
  getMyProfile(await createClient()),
);

/** The published legal pages, for the footer; none when we can't tell. */
export const loadLegalLinks = cache(async (): Promise<LegalLink[]> => {
  try {
    return await listLegalPages(await createClient());
  } catch {
    return [];
  }
});

/** How many unread notifications the bell shows, or null when we can't tell (no badge). */
export async function loadUnreadCount(): Promise<number | null> {
  try {
    return await unreadNotificationCount(await createClient());
  } catch {
    return null;
  }
}

/** For staff, how many moderation cases are open; null for everyone else (or when we can't tell). */
export const loadStaffOpenCount = cache(async (): Promise<number | null> => {
  try {
    const client = await createClient();
    return (await isStaff(client)) ? await getOpenCount(client) : null;
  } catch {
    return null;
  }
});

// Shared by the profile page (server) and ProfileView (client). Constants exported from a
// "use client" file reach the server only as references, so they live here instead.

export const DIARY_PAGE_SIZE = 50;
export const WATCHLIST_PAGE_SIZE = 60;

export const PROFILE_TABS = ["Profile", "Diary", "Lists", "Watchlist"] as const;
export type ProfileTabName = (typeof PROFILE_TABS)[number];

/** The ?tab= value for a tab ("Profile" has none), and back. */
export const tabQuery = (tab: ProfileTabName) =>
  tab === "Profile" ? "" : `?tab=${tab.toLowerCase()}`;

export function tabFrom(param: string | undefined): ProfileTabName {
  return PROFILE_TABS.find((t) => t.toLowerCase() === param) ?? "Profile";
}

// The tabs on a profile, and how much each loads at a time. Shared by the web and the app.

export const DIARY_PAGE_SIZE = 50;
export const WATCHLIST_PAGE_SIZE = 60;

export const PROFILE_TABS = ["Profile", "Diary", "Lists", "Watchlist", "Stats"] as const;
export type ProfileTabName = (typeof PROFILE_TABS)[number];

/** The ?tab= value for a tab ("Profile" has none), and back. */
export const tabQuery = (tab: ProfileTabName) =>
  tab === "Profile" ? "" : `?tab=${tab.toLowerCase()}`;

export function tabFrom(param: string | undefined): ProfileTabName {
  return PROFILE_TABS.find((t) => t.toLowerCase() === param) ?? "Profile";
}

import {
  DIARY_PAGE_SIZE,
  getDiary,
  getFavorites,
  getFollowCounts,
  getRecentReviews,
  getSharedLists,
  getSupporterStats,
  getProfileStats,
  getUserLists,
  getWatchlist,
  getWrappedYears,
  heldNotes,
  isHeld,
  tabFrom,
  usernameRedirect,
  WATCHLIST_PAGE_SIZE,
  type DiaryEntry,
  type FollowCounts,
  type ListSummary,
  type SharedList,
  type WatchlistCard,
} from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import {
  notFoundMetadata,
  previewMetadata,
  profileLd,
  profilePreview,
  siteUrl,
} from "../../../lib/seo";
import { createClient } from "../../../lib/supabase/server";
import { JsonLd } from "../../components/JsonLd";
import { loadProfileAccess } from "./access";
import { BlockedProfile, UnavailableProfile } from "./ProfileStates";
import { ProfileView, type StatsPage } from "./ProfileView";

type Params = {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string; year?: string }>;
};

/** ?year= as a year, or undefined for all time (or anything that is not a year). */
function yearFrom(param: string | undefined): number | undefined {
  if (!param || !/^\d{4}$/.test(param)) return undefined;
  return Number(param);
}

/** "Dana Okafor" is "Dana"; no display name falls back to the username. */
function firstNameOf(displayName: string | null, username: string): string {
  return displayName?.trim().split(/\s+/)[0] || username;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const access = await loadProfileAccess((await params).username);
  if (!access) return notFoundMetadata();
  const { profile, canSee, relationship } = access;
  // Only a public profile the visitor can see is indexed and gets a card. Blocked, suspended and
  // private accounts never are, whoever is looking.
  const visible = canSee && (relationship === "ok" || relationship === "self");
  const open = visible && !profile.is_private;
  let favoritesMedia: "movie" | "tv" | null = null;
  if (open) {
    // The favorites card only exists when there is something on it.
    const favorites = await getFavorites(await createClient(), profile.id).catch(() => null);
    favoritesMedia = favorites?.movie.length ? "movie" : favorites?.tv.length ? "tv" : null;
  }
  return previewMetadata(
    profilePreview(siteUrl(), {
      username: access.username,
      // Your own words that are still being checked stay out of previews.
      displayName: open && !isHeld(profile.held?.displayName) ? profile.display_name : null,
      bio: open && !isHeld(profile.held?.bio) ? profile.bio : null,
      isPrivate: profile.is_private,
      visible,
      favoritesMedia,
    }),
  );
}

export default async function ProfilePage({ params, searchParams }: Params) {
  const [{ username }, { tab: tabParam, year: yearParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  const access = await loadProfileAccess(username);
  if (!access) {
    // A username changed in the last 30 days forwards to the new one.
    const current = await usernameRedirect(await createClient(), username).catch(() => null);
    if (current) redirect(`/u/${current}${tabParam ? `?tab=${encodeURIComponent(tabParam)}` : ""}`);
    notFound();
  }
  const { profile, viewer, followState, canSee, relationship } = access;
  // Nothing else about them is sent to the page (it would tell a blocked person who they are).
  if (relationship === "unavailable") return <UnavailableProfile />;
  if (relationship === "blocked_by_me") {
    return (
      <BlockedProfile
        username={access.username}
        displayName={profile.display_name}
        avatarUrl={profile.avatar_url}
      />
    );
  }

  const client = await createClient();
  const isSelf = followState === "self";
  const person = {
    id: profile.id,
    username: access.username,
    displayName: profile.display_name,
    // Not just hidden: a private bio is never sent to someone who can't see the profile.
    bio: canSee ? profile.bio : null,
    // On your own page: whether your name or bio is waiting for a person to check it.
    heldNotes: [
      ...new Set([...heldNotes(profile.held?.displayName), ...heldNotes(profile.held?.bio)]),
    ],
    avatarUrl: profile.avatar_url,
    isPrivate: profile.is_private,
    supporter: profile.supporter ?? false,
  };
  // Everyone (signed out too) sees the counts of a profile they can see; hidden otherwise.
  // If they fail to load, the header leaves them out rather than showing 0.
  const counts: FollowCounts | null = canSee
    ? await getFollowCounts(client, profile.id).catch(() => null)
    : null;
  const shared = {
    person,
    isSelf,
    signedIn: !!viewer,
    followState: followState === "self" ? ("none" as const) : followState,
    counts,
  };
  if (!canSee) return <ProfileView {...shared} hidden />;

  const tab = tabFrom(tabParam);
  const [favorites, reviews, diary, lists, sharedLists, watchlist] = await Promise.all([
    tab === "Profile" ? getFavorites(client, profile.id) : Promise.resolve(null),
    tab === "Profile" ? getRecentReviews(client, profile.id) : Promise.resolve<DiaryEntry[]>([]),
    tab === "Diary"
      ? getDiary(client, profile.id, { limit: DIARY_PAGE_SIZE })
      : Promise.resolve<DiaryEntry[]>([]),
    tab === "Lists" ? getUserLists(client, profile.id) : Promise.resolve<ListSummary[]>([]),
    // Only on your own profile: which lists you're on or invited to is yours to see.
    tab === "Lists" && isSelf ? getSharedLists(client) : Promise.resolve<SharedList[]>([]),
    tab === "Watchlist"
      ? getWatchlist(client, profile.id, { limit: WATCHLIST_PAGE_SIZE })
      : Promise.resolve<WatchlistCard[]>([]),
  ]);
  // The database decides who may see stats (can_see_user); a hidden answer is the private state.
  let stats: StatsPage | null = null;
  if (tab === "Stats") {
    const year = yearFrom(yearParam);
    const [data, wrappedYears, more] = await Promise.all([
      getProfileStats(client, access.username, year),
      isSelf ? getWrappedYears(client).catch(() => [] as number[]) : Promise.resolve<number[]>([]),
      // Yours alone, and only while you're a supporter; the free stats show even if these fail.
      isSelf && profile.supporter
        ? getSupporterStats(client, year).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (!data) return <ProfileView {...shared} hidden />;
    stats = {
      data,
      year: year ?? null,
      firstName: firstNameOf(profile.display_name, access.username),
      wrappedYear: wrappedYears[0] ?? null,
      more,
    };
  }
  return (
    <>
      {profile.is_private ? null : (
        <JsonLd
          data={profileLd(siteUrl(), {
            username: access.username,
            displayName: isHeld(profile.held?.displayName) ? null : profile.display_name,
          })}
        />
      )}
      <ProfileView
        {...shared}
        tab={tab}
        favorites={favorites ?? { movie: [], tv: [] }}
        reviews={reviews}
        diary={diary}
        lists={lists}
        sharedLists={sharedLists}
        watchlist={watchlist}
        stats={stats}
      />
    </>
  );
}

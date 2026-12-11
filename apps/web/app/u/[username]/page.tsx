import {
  DIARY_PAGE_SIZE,
  getDiary,
  getFavorites,
  getFollowCounts,
  getRecentReviews,
  getSharedLists,
  getUserLists,
  getWatchlist,
  tabFrom,
  WATCHLIST_PAGE_SIZE,
  type DiaryEntry,
  type FollowCounts,
  type ListSummary,
  type SharedList,
  type WatchlistCard,
} from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { loadProfileAccess } from "./access";
import { BlockedProfile, UnavailableProfile } from "./ProfileStates";
import { ProfileView } from "./ProfileView";

type Params = { params: Promise<{ username: string }>; searchParams: Promise<{ tab?: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${decodeParam(username)}` };
}

export default async function ProfilePage({ params, searchParams }: Params) {
  const [{ username }, { tab: tabParam }] = await Promise.all([params, searchParams]);
  const access = await loadProfileAccess(username);
  if (!access) notFound();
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
    avatarUrl: profile.avatar_url,
    isPrivate: profile.is_private,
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
  return (
    <ProfileView
      {...shared}
      tab={tab}
      favorites={favorites ?? { movie: [], tv: [] }}
      reviews={reviews}
      diary={diary}
      lists={lists}
      sharedLists={sharedLists}
      watchlist={watchlist}
    />
  );
}

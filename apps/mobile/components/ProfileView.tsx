import {
  DIARY_PAGE_SIZE,
  getDiary,
  getFavorites,
  getFollowCounts,
  getProfileAccess,
  getRecentReviews,
  getSharedLists,
  getUserLists,
  getWatchlist,
  heldProfileNotes,
  PROFILE_TABS,
  WATCHLIST_PAGE_SIZE,
  type DiaryEntry,
  type FollowCounts,
  type ListSummary,
  type Loaded,
  type ProfileAccess,
  type ProfileRelationship,
  type ProfileTabName,
  type SharedList,
  type TitleCard,
  type WatchlistCard,
  usernameRedirect,
} from "@screenbuff/db";
import { Button, EmptyState, HeldNote, ProfileHeader, Tabs } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { useFollow, type FollowButtonState } from "../lib/useFollow";
import { useLoaded } from "../lib/useLoaded";
import { ErrorText } from "./ErrorText";
import { Loading, NotFound, Unavailable } from "./LoadStates";
import { DiaryTab } from "./profile/DiaryTab";
import { ListsTab } from "./profile/ListsTab";
import { ProfileTab } from "./profile/ProfileTab";
import { StatsTab } from "./profile/StatsTab";
import { WatchlistTab } from "./profile/WatchlistTab";
import { BlockedProfile, ProfileMenu, UnavailableProfile } from "./profile/ProfileStates";
import { UnfollowSheet } from "./UnfollowSheet";

interface ProfileData {
  /** On your own, with a name or bio that is still being checked. */
  profile: ProfileAccess["profile"];
  username: string;
  isSelf: boolean;
  /** "blocked_by_me" and "unavailable" show their own screens. */
  relationship: ProfileRelationship;
  followState: FollowButtonState;
  /** Null when you can't see them (private) or they couldn't be loaded. */
  counts: FollowCounts | null;
  /** Null on a private profile you can't see. */
  content: {
    favorites: { movie: TitleCard[]; tv: TitleCard[] };
    reviews: DiaryEntry[];
    diary: DiaryEntry[];
    lists: ListSummary[];
    /** Friends' lists you're on or invited to (your own profile only). */
    sharedLists: SharedList[];
    watchlist: WatchlistCard[];
  } | null;
}

async function loadContent(userId: string, isSelf: boolean): Promise<ProfileData["content"]> {
  const client = supabase();
  const [favorites, reviews, diary, lists, sharedLists, watchlist] = await Promise.all([
    getFavorites(client, userId),
    getRecentReviews(client, userId),
    getDiary(client, userId, { limit: DIARY_PAGE_SIZE }),
    getUserLists(client, userId),
    isSelf ? getSharedLists(client) : Promise.resolve<SharedList[]>([]),
    getWatchlist(client, userId, { limit: WATCHLIST_PAGE_SIZE }),
  ]);
  return { favorites, reviews, diary, lists, sharedLists, watchlist };
}

/** Someone's profile, as the web's /u/[username] page loads it (private ones stay hidden). */
async function loadProfile(
  username: string,
  viewerId: string | null,
): Promise<Loaded<ProfileData>> {
  const client = supabase();
  const access = await getProfileAccess(client, username, viewerId);
  if (!access) return { status: "not_found" };
  const { profile, followState, canSee, relationship } = access;
  const [counts, content] = canSee
    ? await Promise.all([
        // If the counts fail to load, the header leaves them out rather than showing 0.
        getFollowCounts(client, profile.id).catch(() => null),
        loadContent(profile.id, followState === "self"),
      ])
    : [null, null];
  return {
    status: "ok",
    data: {
      profile,
      username: access.username,
      isSelf: followState === "self",
      relationship,
      followState: followState === "self" ? "none" : followState,
      counts,
      content,
    },
  };
}

/**
 * A person's profile (ui_kits/mobile/OtherScreens.jsx): the header (avatar, name, counts, Follow),
 * then the Profile, Diary, Lists or Watchlist tab. A private profile you can't see stops after the
 * header. It loads again each time it comes into view, so something you just logged shows up.
 */
export function ProfileView({
  username,
  viewerId,
  initialTab = "Profile",
  footer,
}: {
  username: string;
  viewerId: string | null;
  initialTab?: ProfileTabName;
  /** Under the tabs: the Profile tab adds account settings and signing out. */
  footer?: ReactNode;
}) {
  const { loaded, reload, retry } = useLoaded(
    useCallback(() => loadProfile(username, viewerId), [username, viewerId]),
  );
  const [tab, setTab] = useState<ProfileTabName>(initialTab);
  const router = useRouter();
  const notFound = loaded?.status === "not_found";

  // A username changed in the last 30 days forwards to the new one, as on the website.
  useEffect(() => {
    if (!notFound) return;
    let live = true;
    usernameRedirect(supabase(), username)
      .then((current) => {
        if (live && current) router.replace(`/u/${current}`);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [notFound, username, router]);

  // The footer (settings, sign out) shows whatever happens, so it works offline too.
  return (
    <YStack gap={24}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" && loaded.data.relationship === "unavailable" ? (
        <UnavailableProfile />
      ) : null}
      {loaded?.status === "ok" && loaded.data.relationship === "blocked_by_me" ? (
        <BlockedProfile
          username={loaded.data.username}
          displayName={loaded.data.profile.display_name}
          avatarUrl={loaded.data.profile.avatar_url}
          onChanged={() => void reload()}
        />
      ) : null}
      {loaded?.status === "ok" &&
      loaded.data.relationship !== "unavailable" &&
      loaded.data.relationship !== "blocked_by_me" ? (
        <>
          <Header data={loaded.data} signedIn={viewerId !== null} onChanged={() => void reload()} />
          {loaded.data.content ? (
            <YStack gap={20}>
              <Tabs
                items={MOBILE_TABS}
                value={tab}
                onChange={(next) => setTab(next as ProfileTabName)}
              />
              <TabBody
                tab={tab}
                data={loaded.data}
                content={loaded.data.content}
                signedIn={viewerId !== null}
                onChanged={() => void reload()}
              />
            </YStack>
          ) : (
            <EmptyState title="This account is private." />
          )}
        </>
      ) : null}
      {footer}
    </YStack>
  );
}

const MOBILE_TABS: string[] = [...PROFILE_TABS];

/** "Dana Okafor" is "Dana"; no display name falls back to the username. */
function firstNameOf(data: ProfileData): string {
  return data.profile.display_name?.trim().split(/\s+/)[0] || data.username;
}

const nameOf = (data: ProfileData) => data.profile.display_name || `@${data.username}`;

function Header({
  data,
  signedIn,
  onChanged,
}: {
  data: ProfileData;
  signedIn: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { profile, username, counts } = data;
  const follow = useFollow(username, data.followState, signedIn, onChanged);
  return (
    <YStack gap={12}>
      <ProfileHeader
        name={nameOf(data)}
        handle={profile.display_name ? username : undefined}
        avatarUrl={profile.avatar_url}
        badges={profile.supporter ? ["supporter"] : []}
        bio={data.content ? profile.bio : null}
        isSelf={data.isSelf}
        isPrivate={profile.is_private}
        followState={follow.state}
        onFollow={follow.press}
        followLoading={follow.busy}
        followers={counts?.followers ?? 0}
        following={counts?.following ?? 0}
        hideCounts={!counts}
        onOpenFollowers={() => router.push(`/u/${username}/followers`)}
        onOpenFollowing={() => router.push(`/u/${username}/following`)}
      />
      <HeldNote notes={heldProfileNotes(profile.held)} />
      {signedIn && !data.isSelf ? (
        <ProfileMenu username={username} name={nameOf(data)} onChanged={onChanged} />
      ) : null}
      {data.isSelf ? (
        <XStack>
          <Button
            label="Edit profile"
            variant="secondary"
            onPress={() => router.push("/settings/profile")}
          />
        </XStack>
      ) : null}
      <ErrorText>{follow.error}</ErrorText>
      <UnfollowSheet
        username={username}
        open={follow.confirming}
        onUnfollow={follow.confirmUnfollow}
        onCancel={follow.cancelUnfollow}
      />
    </YStack>
  );
}

function TabBody({
  tab,
  data,
  content,
  signedIn,
  onChanged,
}: {
  signedIn: boolean;
  onChanged: () => void;
  tab: ProfileTabName;
  data: ProfileData;
  content: NonNullable<ProfileData["content"]>;
}) {
  const { username, isSelf } = data;
  const userId = data.profile.id;
  const supporter = data.profile.supporter ?? false;
  switch (tab) {
    case "Diary":
      return <DiaryTab userId={userId} initial={content.diary} />;
    case "Lists":
      return (
        <ListsTab
          username={username}
          isSelf={isSelf}
          lists={content.lists}
          sharedLists={content.sharedLists}
        />
      );
    case "Stats":
      return (
        <StatsTab
          username={username}
          isOwn={isSelf}
          supporter={supporter}
          ownerFirstName={firstNameOf(data)}
        />
      );
    case "Watchlist":
      return (
        <WatchlistTab
          userId={userId}
          username={username}
          isSelf={isSelf}
          initial={content.watchlist}
        />
      );
    default:
      return (
        <ProfileTab
          isSelf={isSelf}
          author={nameOf(data)}
          username={username}
          supporter={supporter}
          signedIn={signedIn}
          onChanged={onChanged}
          favorites={content.favorites}
          reviews={content.reviews}
        />
      );
  }
}

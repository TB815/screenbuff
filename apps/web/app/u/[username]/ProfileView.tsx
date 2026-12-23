"use client";

import {
  DIARY_PAGE_SIZE,
  PROFILE_TABS,
  tabQuery,
  WATCHLIST_PAGE_SIZE,
  type DiaryEntry,
  type FollowCounts,
  type HeldNotes,
  type ListSummary,
  type ProfileStats,
  type ProfileTabName,
  type SharedList,
  type SupporterStats,
  type TitleCard,
  type WatchlistCard,
} from "@screenbuff/db";
import { Body, Button, EmptyState, HeldNote, ProfileHeader, Tabs } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { XStack, YStack } from "tamagui";
import { Content } from "../../components/Content";
import { ProfileMenu } from "./ProfileStates";
import { DiaryTab } from "./DiaryTab";
import { ListsTab } from "./ListsTab";
import { ProfileTab } from "./ProfileTab";
import { StatsTab } from "./StatsTab";
import { UnfollowDialog } from "./UnfollowDialog";
import { WatchlistTab } from "./WatchlistTab";
import { type FollowButtonState, useFollow } from "./useFollow";

export type ProfilePerson = {
  id: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  /** Your own, while your name or bio waits for a person to check it. */
  heldNotes: HeldNotes;
  avatarUrl: string | null;
  isPrivate: boolean;
  supporter: boolean;
};

/** What the Stats tab needs: the numbers, the year picked, and your Wrapped year when it is open. */
export type StatsPage = {
  data: ProfileStats;
  year: number | null;
  firstName: string;
  wrappedYear: number | null;
  /** The extra stats: only a supporter's own, on their own profile. */
  more: SupporterStats | null;
};

type Props = {
  person: ProfilePerson;
  isSelf: boolean;
  signedIn: boolean;
  followState: FollowButtonState;
  /** Null when you can't see them (private) or they couldn't be loaded. */
  counts: FollowCounts | null;
} & (
  | { hidden: true }
  | {
      hidden?: false;
      tab: ProfileTabName;
      favorites: { movie: TitleCard[]; tv: TitleCard[] };
      reviews: DiaryEntry[];
      diary: DiaryEntry[];
      lists: ListSummary[];
      /** Friends' lists you're on or invited to (your own profile only). */
      sharedLists: SharedList[];
      watchlist: WatchlistCard[];
      /** Only on the Stats tab. */
      stats: StatsPage | null;
    }
);

/**
 * /u/[username]: the header (avatar, name, counts, Follow), then the Profile, Diary, Lists,
 * Watchlist or Stats tab. A private profile you can't see stops after the header.
 */
export function ProfileView(props: Props) {
  const router = useRouter();
  const { person, isSelf, counts } = props;
  const name = person.displayName || `@${person.username}`;
  const base = `/u/${encodeURIComponent(person.username)}`;
  const follow = useFollow(person.username, props.followState, props.signedIn);

  return (
    <Content>
      <YStack gap={32}>
        <YStack gap={12}>
          <ProfileHeader
            name={name}
            handle={person.displayName ? person.username : undefined}
            avatarUrl={person.avatarUrl}
            badges={person.supporter ? ["supporter"] : []}
            bio={props.hidden ? null : person.bio}
            isSelf={isSelf}
            isPrivate={person.isPrivate}
            followState={follow.state}
            onFollow={follow.press}
            followLoading={follow.busy}
            followers={counts?.followers ?? 0}
            following={counts?.following ?? 0}
            hideCounts={!counts}
            onOpenFollowers={() => router.push(`${base}/followers`)}
            onOpenFollowing={() => router.push(`${base}/following`)}
          />
          <HeldNote notes={person.heldNotes} />
          {props.signedIn && !isSelf ? (
            <ProfileMenu username={person.username} name={name} />
          ) : null}
          {isSelf ? (
            <XStack>
              <Button
                label="Edit profile"
                variant="secondary"
                onPress={() => router.push("/settings/profile")}
              />
            </XStack>
          ) : null}
          {follow.error ? (
            <Body role="alert" color="$danger">
              {follow.error}
            </Body>
          ) : null}
        </YStack>
        <UnfollowDialog
          username={person.username}
          open={follow.confirming}
          onUnfollow={follow.confirmUnfollow}
          onCancel={follow.cancelUnfollow}
        />

        {props.hidden ? (
          <EmptyState title="This account is private." />
        ) : (
          <YStack gap={24}>
            <Tabs
              items={[...PROFILE_TABS]}
              value={props.tab}
              onChange={(next) => router.push(`${base}${tabQuery(next as ProfileTabName)}`)}
            />
            {props.tab === "Diary" ? (
              <DiaryTab userId={person.id} initial={props.diary} pageSize={DIARY_PAGE_SIZE} />
            ) : props.tab === "Lists" ? (
              <ListsTab
                username={person.username}
                isSelf={isSelf}
                lists={props.lists}
                sharedLists={props.sharedLists}
              />
            ) : props.tab === "Stats" ? (
              props.stats ? (
                <StatsTab
                  stats={props.stats.data}
                  year={props.stats.year}
                  base={base}
                  isOwn={isSelf}
                  ownerFirstName={props.stats.firstName}
                  wrappedYear={props.stats.wrappedYear}
                  more={props.stats.more}
                />
              ) : null
            ) : props.tab === "Watchlist" ? (
              <WatchlistTab
                userId={person.id}
                username={person.username}
                isSelf={isSelf}
                initial={props.watchlist}
                pageSize={WATCHLIST_PAGE_SIZE}
              />
            ) : (
              <ProfileTab
                isSelf={isSelf}
                author={name}
                username={person.username}
                supporter={person.supporter}
                signedIn={props.signedIn}
                favorites={props.favorites}
                reviews={props.reviews}
              />
            )}
          </YStack>
        )}
      </YStack>
    </Content>
  );
}

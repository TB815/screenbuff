"use client";

import type { DiaryEntry, FollowCounts, TitleCard } from "@screenbuff/db";
import { Body, EmptyState, ProfileHeader, Tabs } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { Content } from "../../components/Content";
import { DiaryTab } from "./DiaryTab";
import { ProfileTab } from "./ProfileTab";
import { UnfollowDialog } from "./UnfollowDialog";
import { DIARY_PAGE_SIZE, PROFILE_TABS, type ProfileTabName, tabQuery } from "./tabs";
import { type FollowButtonState, useFollow } from "./useFollow";

export type ProfilePerson = {
  id: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  isPrivate: boolean;
};

type Props = {
  person: ProfilePerson;
  isSelf: boolean;
  signedIn: boolean;
  followState: FollowButtonState;
  /** Null when they couldn't be loaded (signed out) or you can't see them (private). */
  counts: FollowCounts | null;
} & (
  | { hidden: true }
  | {
      hidden?: false;
      tab: ProfileTabName;
      favorites: { movie: TitleCard[]; tv: TitleCard[] };
      reviews: DiaryEntry[];
      diary: DiaryEntry[];
    }
);

/**
 * /u/[username]: the header (avatar, name, counts, Follow), then the Profile, Diary, Lists or
 * Watchlist tab. A private profile you can't see stops after the header.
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
          {follow.failed ? (
            <Body role="alert" color="$danger">
              We couldn&apos;t update that just now. Try again.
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
              <EmptyState title="No lists yet">Lists show up here.</EmptyState>
            ) : props.tab === "Watchlist" ? (
              <EmptyState title="Nothing on the watchlist yet">
                Movies and shows saved for later show up here.
              </EmptyState>
            ) : (
              <ProfileTab
                isSelf={isSelf}
                author={name}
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

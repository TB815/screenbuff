"use client";

import type { DiaryEntry, TitleCard } from "@screenbuff/db";
import { Body, EmptyState, Heading, Tabs, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { Content } from "../../components/Content";
import { DiaryTab } from "./DiaryTab";
import { ProfileTab } from "./ProfileTab";

export const DIARY_PAGE_SIZE = 50;

export type ProfilePerson = {
  id: string;
  username: string;
  displayName: string | null;
  bio: string | null;
};

type Props = {
  person: ProfilePerson;
  isSelf: boolean;
} & (
  | { hidden: true }
  | {
      hidden?: false;
      tab: "Profile" | "Diary";
      favorites: { movie: TitleCard[]; tv: TitleCard[] };
      reviews: DiaryEntry[];
      diary: DiaryEntry[];
    }
);

/** /u/[username]: a person's name, then the Profile tab (favorites, reviews) or their Diary. */
export function ProfileView(props: Props) {
  const router = useRouter();
  const { person } = props;
  const name = person.displayName || `@${person.username}`;
  const base = `/u/${encodeURIComponent(person.username)}`;

  return (
    <Content>
      <YStack gap={32}>
        <YStack gap={6}>
          <Heading render="h1" fontSize={40} lineHeight={textLineHeight(44)}>
            {name}
          </Heading>
          {person.displayName ? <Body color="$textMuted">@{person.username}</Body> : null}
          {person.bio && !props.hidden ? <Body color="$textSoft">{person.bio}</Body> : null}
        </YStack>

        {props.hidden ? (
          <EmptyState title="This account is private." />
        ) : (
          <YStack gap={24}>
            <Tabs
              items={["Profile", "Diary"]}
              value={props.tab}
              onChange={(next) => router.push(next === "Diary" ? `${base}?tab=diary` : base)}
            />
            {props.tab === "Diary" ? (
              <DiaryTab userId={person.id} initial={props.diary} pageSize={DIARY_PAGE_SIZE} />
            ) : (
              <ProfileTab
                isSelf={props.isSelf}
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

"use client";

import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  type DiaryEntry,
  type FeedItem,
  type TitleCard,
  diaryDay,
  homeEmpty,
} from "@screenbuff/db";
import { Body, DiaryRow, EmptyState, Heading, PosterRow, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { Content } from "../components/Content";
import { FriendsFeed } from "./FriendsFeed";

export type HomeRow = { key: string; title: string; titles: TitleCard[] };

function asTitle(t: TitleCard) {
  return { media_type: t.media_type as "movie" | "tv", tmdb_id: t.tmdb_id, name: t.name };
}

export function HomeView({
  username,
  rows,
  recent,
  feed,
  failed,
}: {
  username: string;
  rows: HomeRow[];
  recent: DiaryEntry[];
  /** The first page of the friends feed, or null when it couldn't be loaded. */
  feed: FeedItem[] | null;
  /** Some of the rows or the recent logs couldn't be loaded. */
  failed: boolean;
}) {
  const router = useRouter();
  const filled = rows.filter((row) => row.titles.length > 0);

  const empty = homeEmpty({
    rows: filled.length,
    recent: recent.length,
    feed: feed?.length ?? 0,
    failed,
  });

  return (
    <Content>
      <YStack gap={40}>
        <YStack gap={8}>
          <Heading render="h1" fontSize={56} lineHeight={textLineHeight(56)} letterSpacing={-1.7}>
            What did you watch?
          </Heading>
          <Body color="$textMuted">Welcome, @{username}</Body>
        </YStack>

        {recent.length > 0 ? (
          <YStack gap={8} maxWidth={640}>
            <Heading render="h2">Your recent logs</Heading>
            <YStack>
              {recent.map((log) => {
                const { day, weekday } = diaryDay(log.watched_on);
                return (
                  <DiaryRow
                    key={log.id}
                    day={day}
                    weekday={weekday}
                    title={log.title.name}
                    kind={log.title.media_type === "tv" ? "tv" : "film"}
                    rating={log.rating}
                    rewatch={log.is_rewatch}
                    review={!!log.review}
                    imported={log.source === "import"}
                    onPress={() => router.push(titlePath(asTitle(log.title)))}
                  />
                );
              })}
            </YStack>
          </YStack>
        ) : null}

        <FriendsFeed initial={feed} />

        {filled.map((row) => (
          <PosterRow
            key={row.key}
            title={row.title}
            items={row.titles.map((t) => ({
              key: `${t.media_type}:${t.tmdb_id}`,
              title: t.name,
              kind: t.media_type === "tv" ? "tv" : "film",
              imageUrl: imageUrl(t.poster_path, "w342"),
              onPress: () => router.push(titlePath(asTitle(t))),
            }))}
          />
        ))}

        {empty === "failed" ? (
          <EmptyState glyph="!" title="We couldn't load this right now. Try again in a minute." />
        ) : null}
        {empty === "empty" ? (
          <EmptyState title="Nothing here yet">
            Search for something you watched recently and log it.
          </EmptyState>
        ) : null}
      </YStack>
    </Content>
  );
}

"use client";

import { imageUrl, titlePath } from "@screenbuff/catalog";
import type { DiaryEntry, TitleCard } from "@screenbuff/db";
import { Body, DiaryRow, EmptyState, Heading, PosterRow, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { Content } from "../components/Content";

export type HomeRow = { key: string; title: string; titles: TitleCard[] };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function asTitle(t: TitleCard) {
  return { media_type: t.media_type as "movie" | "tv", tmdb_id: t.tmdb_id, name: t.name };
}

export function HomeView({
  username,
  rows,
  recent,
}: {
  username: string;
  rows: HomeRow[];
  recent: DiaryEntry[];
}) {
  const router = useRouter();
  const filled = rows.filter((row) => row.titles.length > 0);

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
                // watched_on is a plain date; read it as UTC so the day never shifts.
                const date = new Date(`${log.watched_on}T00:00:00Z`);
                return (
                  <DiaryRow
                    key={log.id}
                    day={String(date.getUTCDate())}
                    weekday={WEEKDAYS[date.getUTCDay()] ?? ""}
                    title={log.title.name}
                    kind={log.title.media_type === "tv" ? "tv" : "film"}
                    rating={log.rating}
                    rewatch={log.is_rewatch}
                    review={!!log.review}
                    onPress={() => router.push(titlePath(asTitle(log.title)))}
                  />
                );
              })}
            </YStack>
          </YStack>
        ) : null}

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

        {filled.length === 0 && recent.length === 0 ? (
          <EmptyState title="Nothing here yet">
            Search for something you watched recently and log it.
          </EmptyState>
        ) : null}
      </YStack>
    </Content>
  );
}

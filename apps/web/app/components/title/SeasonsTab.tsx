"use client";

import type { SeasonWithEpisodes } from "@screenbuff/db";
import { Body, EmptyState, episodeCode, fontFamilies, Heading } from "@screenbuff/ui";
import { XStack, YStack } from "tamagui";

/** A show's seasons and episodes, read-only. */
export function SeasonsTab({ seasons }: { seasons: SeasonWithEpisodes[] }) {
  if (seasons.length === 0) return <EmptyState title="No episodes listed yet" />;
  return (
    <YStack gap={32} maxWidth={720}>
      {seasons.map((season) => (
        <YStack key={season.id} gap={8}>
          <Heading render="h2" fontSize={20}>
            {season.name || `Season ${season.season_number}`}
          </Heading>
          {season.episodes.map((ep) => (
            <XStack
              key={ep.id}
              gap={14}
              minHeight={44}
              alignItems="center"
              borderBottomWidth={1}
              borderBottomColor="$border"
            >
              <Body color="$textMuted" width={64} fontFamily={fontFamilies.mono} fontSize={13}>
                {episodeCode(ep.season_number, ep.episode_number)}
              </Body>
              <Body flex={1}>{ep.name || `Episode ${ep.episode_number}`}</Body>
              {ep.air_date ? (
                <Body color="$textMuted" fontSize={13}>
                  {ep.air_date}
                </Body>
              ) : null}
            </XStack>
          ))}
        </YStack>
      ))}
    </YStack>
  );
}

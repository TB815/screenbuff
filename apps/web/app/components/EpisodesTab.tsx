"use client";

import { toggleEpisodeWatched, type SeasonWithEpisodes } from "@screenbuff/db";
import { Body, Button, EmptyState, episodeCode, fontFamilies, Heading, Icon } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { Button as TamaguiButton, View, XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";

export interface EpisodesTabProps {
  seasons: SeasonWithEpisodes[];
  signedIn: boolean;
  /** Episode ids you've checked off. */
  watched: number[];
  /** Opens the log dialog for one season ("Review this season"). */
  onReviewSeason(season: SeasonWithEpisodes): void;
}

const saveFailed = "We couldn't save that just now. Try again in a moment.";

/**
 * A show's seasons and episodes. Signed in, each episode has a check toggle and each season
 * has "Mark season watched" and "Review this season". Checking episodes off is private
 * progress tracking: it never adds anything to your diary.
 */
export function EpisodesTab({ seasons, signedIn, watched, onReviewSeason }: EpisodesTabProps) {
  const [done, setDone] = useState(() => new Set(watched));
  const [error, setError] = useState<string | undefined>();

  useEffect(() => setDone(new Set(watched)), [watched]);

  const [savingSeason, setSavingSeason] = useState<number | null>(null);

  const apply = (ids: number[], on: boolean) =>
    setDone((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  /**
   * One episode flips straight away (and back if saving fails). A whole season shows as saving
   * and flips once it's saved, so leaving the page early never loses part of it silently.
   */
  async function setWatched(ids: number[], on: boolean, seasonId?: number) {
    setError(undefined);
    if (seasonId === undefined) apply(ids, on);
    else setSavingSeason(seasonId);
    try {
      const client = createClient();
      await Promise.all(ids.map((id) => toggleEpisodeWatched(client, id, on)));
      if (seasonId !== undefined) apply(ids, on);
    } catch {
      if (seasonId === undefined) apply(ids, !on);
      setError(saveFailed);
    } finally {
      if (seasonId !== undefined) setSavingSeason(null);
    }
  }

  if (seasons.length === 0) return <EmptyState title="No episodes listed yet" />;
  return (
    <YStack gap={32} maxWidth={720}>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      {seasons.map((season) => {
        const label = season.name || `Season ${season.season_number}`;
        const ids = season.episodes.map((e) => e.id);
        const allWatched = ids.length > 0 && ids.every((id) => done.has(id));
        return (
          <YStack key={season.id} gap={8} role="region" aria-label={label}>
            <XStack alignItems="center" gap={12} flexWrap="wrap">
              <Heading render="h2" fontSize={20} flex={1}>
                {label}
              </Heading>
              {signedIn ? (
                <>
                  <Button
                    label={allWatched ? "Mark season unwatched" : "Mark season watched"}
                    variant="secondary"
                    disabled={ids.length === 0}
                    loading={savingSeason === season.id}
                    onPress={() =>
                      void setWatched(
                        allWatched ? ids : ids.filter((id) => !done.has(id)),
                        !allWatched,
                        season.id,
                      )
                    }
                  />
                  <Button
                    label="Review this season"
                    variant="ghost"
                    onPress={() => onReviewSeason(season)}
                  />
                </>
              ) : null}
            </XStack>
            {season.episodes.map((ep) => {
              const code = episodeCode(ep.season_number, ep.episode_number);
              const name = ep.name || `Episode ${ep.episode_number}`;
              const on = done.has(ep.id);
              return (
                <XStack
                  key={ep.id}
                  gap={14}
                  minHeight={44}
                  alignItems="center"
                  borderBottomWidth={1}
                  borderBottomColor="$border"
                >
                  {signedIn ? (
                    <TamaguiButton
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`Watched ${code}, ${name}`}
                      onPress={() => void setWatched([ep.id], !on)}
                      width={44}
                      height={44}
                      padding={0}
                      alignItems="center"
                      justifyContent="center"
                      borderWidth={0}
                      backgroundColor="transparent"
                      cursor="pointer"
                    >
                      <View
                        width={24}
                        height={24}
                        borderRadius={6}
                        borderWidth={2}
                        borderColor={on ? "$accent" : "$borderStrong"}
                        backgroundColor={on ? "$accent" : "transparent"}
                        alignItems="center"
                        justifyContent="center"
                      >
                        {on ? <Icon name="check" size={16} color="$onAccent" /> : null}
                      </View>
                    </TamaguiButton>
                  ) : null}
                  <Body color="$textMuted" width={64} fontFamily={fontFamilies.mono} fontSize={13}>
                    {code}
                  </Body>
                  <Body flex={1}>{name}</Body>
                  {ep.air_date ? (
                    <Body color="$textMuted" fontSize={13}>
                      {ep.air_date}
                    </Body>
                  ) : null}
                </XStack>
              );
            })}
          </YStack>
        );
      })}
    </YStack>
  );
}

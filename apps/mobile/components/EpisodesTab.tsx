import {
  episodeName,
  SAVE_FAILED_COPY,
  seasonName,
  seasonWatchToggle,
  toggleEpisodeWatched,
  type SeasonWithEpisodes,
} from "@screenbuff/db";
import { Body, Button, EmptyState, episodeCode, fontFamilies, Heading, Icon } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { View, XStack, YStack } from "tamagui";
import { supabase } from "../lib/supabase";

export interface EpisodesTabProps {
  seasons: SeasonWithEpisodes[];
  signedIn: boolean;
  /** Episode ids you've checked off. */
  watched: number[];
  /** Opens the log sheet for one season ("Review this season"). */
  onReviewSeason(season: SeasonWithEpisodes): void;
}

/**
 * A show's seasons and episodes, as on the web. Signed in, each episode has a check toggle and
 * each season has "Mark season watched" and "Review this season". Checking episodes off is
 * private progress tracking: it never adds anything to your diary.
 */
export function EpisodesTab({ seasons, signedIn, watched, onReviewSeason }: EpisodesTabProps) {
  const [done, setDone] = useState(() => new Set(watched));
  const [error, setError] = useState<string | undefined>();
  const [savingSeason, setSavingSeason] = useState<number | null>(null);

  useEffect(() => setDone(new Set(watched)), [watched]);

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
   * and flips once it's saved, so leaving early never loses part of it silently.
   */
  async function setWatched(ids: number[], on: boolean, seasonId?: number) {
    setError(undefined);
    if (seasonId === undefined) apply(ids, on);
    else setSavingSeason(seasonId);
    try {
      const client = supabase();
      await Promise.all(ids.map((id) => toggleEpisodeWatched(client, id, on)));
      if (seasonId !== undefined) apply(ids, on);
    } catch {
      if (seasonId === undefined) apply(ids, !on);
      setError(SAVE_FAILED_COPY);
    } finally {
      if (seasonId !== undefined) setSavingSeason(null);
    }
  }

  if (seasons.length === 0) return <EmptyState title="No episodes listed yet" />;
  return (
    <YStack gap={28}>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      {seasons.map((season) => {
        const label = seasonName(season);
        const toggle = seasonWatchToggle(
          season.episodes.map((e) => e.id),
          done,
        );
        return (
          <YStack key={season.id} gap={4} role="region" aria-label={label}>
            <Heading fontSize={20}>{label}</Heading>
            {signedIn ? (
              <XStack gap={8} flexWrap="wrap" paddingVertical={4}>
                <Button
                  label={toggle.allWatched ? "Mark season unwatched" : "Mark season watched"}
                  variant="secondary"
                  disabled={season.episodes.length === 0}
                  loading={savingSeason === season.id}
                  onPress={() => void setWatched(toggle.ids, toggle.on, season.id)}
                />
                <Button
                  label="Review this season"
                  variant="ghost"
                  onPress={() => onReviewSeason(season)}
                />
              </XStack>
            ) : null}
            {season.episodes.map((ep) => {
              const code = episodeCode(ep.season_number, ep.episode_number);
              const name = episodeName(ep);
              const on = done.has(ep.id);
              const row = (
                <>
                  {signedIn ? (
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
                  ) : null}
                  <Body color="$textMuted" width={56} fontFamily={fontFamilies.mono} fontSize={13}>
                    {code}
                  </Body>
                  <Body flex={1}>{name}</Body>
                  {ep.air_date ? (
                    <Body color="$textMuted" fontSize={13}>
                      {ep.air_date}
                    </Body>
                  ) : null}
                </>
              );
              // Signed in, the whole row is the checkbox (a bigger target than the box alone).
              return signedIn ? (
                <Pressable
                  key={ep.id}
                  role="checkbox"
                  aria-checked={on}
                  aria-label={`Watched ${code}, ${name}`}
                  onPress={() => void setWatched([ep.id], !on)}
                  style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                >
                  <XStack
                    flex={1}
                    alignItems="center"
                    gap={14}
                    minHeight={48}
                    borderBottomWidth={1}
                    borderBottomColor="$border"
                  >
                    {row}
                  </XStack>
                </Pressable>
              ) : (
                <XStack
                  key={ep.id}
                  gap={14}
                  minHeight={44}
                  alignItems="center"
                  borderBottomWidth={1}
                  borderBottomColor="$border"
                >
                  {row}
                </XStack>
              );
            })}
          </YStack>
        );
      })}
    </YStack>
  );
}

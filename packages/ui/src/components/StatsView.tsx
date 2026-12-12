import type { ReactNode } from "react";
import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { BarList, type BarListItem } from "./BarList";
import { Chip } from "./Chip";
import { EmptyState } from "./EmptyState";
import { focusRing } from "./focus";
import { RatingHistogram } from "./RatingHistogram";
import { StatTile } from "./StatTile";

/** Already formatted for display; build it from ProfileStats with the helpers in @screenbuff/db. */
export interface StatsViewData {
  films: number;
  shows: number;
  /** formatHours(...), e.g. "412h". */
  hours: string;
  /** Ten counts, for 0.5 through 5.0 stars (ratingBuckets). */
  ratingCounts: number[];
  genres: BarListItem[];
  actors: BarListItem[];
  directors: BarListItem[];
  /** Hours watched, Movies then TV (movieTvBars). */
  movieTv: BarListItem[];
  /** Twelve counts, January first; null for all time. */
  months: number[] | null;
}

/** The id of the Wrapped entry card, so a screen can put focus back on it after Wrapped closes. */
export const WRAPPED_ENTRY_ID = "wrapped-entry";

export interface StatsViewProps {
  stats: StatsViewData;
  /** The year being shown, or null for all time. */
  year: number | null;
  /** Years that have logs, newest first. */
  years: number[];
  onYearChange: (year: number | null) => void;
  /** Their own stats ("How you rate") or someone else's ("How Dana rates"). */
  isOwn: boolean;
  ownerFirstName?: string;
  /** Their own Wrapped, when there is one to play. */
  wrappedEntry?: { year: number; onPlay: () => void };
}

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View backgroundColor="$surface1" borderRadius={radius.lg} padding={16} gap={14}>
      <Text
        role="heading"
        color="$text"
        fontFamily={fontFamilies.display}
        fontSize={fontSize.subheading}
        lineHeight={textLineHeight(22)}
        fontWeight={fontWeight.bold}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function MonthBars({ counts }: { counts: number[] }) {
  const max = Math.max(1, ...counts);
  const top = counts.indexOf(Math.max(...counts));
  const label = `Logs per month, most in ${MONTH_NAMES[top] ?? "January"}`;
  return (
    <View role="img" aria-label={label}>
      <XStack alignItems="flex-end" gap={4} height={88}>
        {counts.slice(0, 12).map((c, i) => (
          <View
            key={i}
            flex={1}
            height={Math.max(4, (c / max) * 88)}
            borderRadius={radius.xs}
            backgroundColor={i === top ? "$sticker" : "$accent"}
          />
        ))}
      </XStack>
      <XStack marginTop={6} gap={4} aria-hidden>
        {MONTHS.map((m, i) => (
          <Text
            key={i}
            flex={1}
            textAlign="center"
            color="$textMuted"
            fontFamily={fontFamilies.mono}
            fontSize={11}
            lineHeight={textLineHeight(14)}
            fontWeight={fontWeight.medium}
          >
            {m}
          </Text>
        ))}
      </XStack>
    </View>
  );
}

function WrappedEntry({ year, onPlay }: { year: number; onPlay: () => void }) {
  return (
    <TamaguiButton
      id={WRAPPED_ENTRY_ID}
      role="button"
      aria-label={`Play your ${year} Wrapped`}
      onPress={onPlay}
      minHeight={72}
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={18}
      paddingHorizontal={16}
      borderWidth={0}
      borderRadius={radius.lg}
      backgroundColor="$accent"
      cursor="pointer"
      {...focusRing}
    >
      <Text
        color="$onAccent"
        fontFamily={fontFamilies.fat}
        fontSize={fontSize.fatMd}
        lineHeight={textLineHeight(fontSize.fatMd)}
        transform={[{ rotate: "-5deg" }]}
      >
        {year}
      </Text>
      <YStack flex={1}>
        <Text
          color="$onAccent"
          fontFamily={fontFamilies.display}
          fontSize={fontSize.subheading}
          lineHeight={textLineHeight(22)}
          fontWeight={fontWeight.bold}
        >
          Your year, wrapped
        </Text>
        <Text
          color="$onAccent"
          marginTop={2}
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
        >
          Five slides. Takes a minute.
        </Text>
      </YStack>
      <View
        backgroundColor="$onAccent"
        borderRadius={radius.md}
        paddingVertical={9}
        paddingHorizontal={14}
      >
        <Text
          color="$accent"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.bold}
        >
          Play
        </Text>
      </View>
    </TamaguiButton>
  );
}

/**
 * A profile's Stats tab: the year picker, an optional Wrapped entry card, tiles and charts.
 * A section with nothing in it is left out; no logs at all shows one friendly note.
 */
export function StatsView({
  stats,
  year,
  years,
  onYearChange,
  isOwn,
  ownerFirstName,
  wrappedEntry,
}: StatsViewProps) {
  const noLogs = stats.films + stats.shows === 0;
  const ratingsTitle = isOwn ? "How you rate" : `How ${ownerFirstName?.trim() || "they"} rates`;
  const hasRatings = stats.ratingCounts.some((c) => c > 0);
  const hasMovieTv = stats.movieTv.some((i) => i.value > 0);
  const hasMonths = year !== null && stats.months !== null && stats.months.some((c) => c > 0);

  return (
    <YStack gap={12} paddingTop={20}>
      {wrappedEntry ? <WrappedEntry {...wrappedEntry} /> : null}
      {years.length > 0 ? (
        <XStack role="group" aria-label="Time range" gap={8} flexWrap="wrap">
          <Chip selected={year === null} onPress={() => onYearChange(null)}>
            All time
          </Chip>
          {years.map((y) => (
            <Chip key={y} selected={year === y} onPress={() => onYearChange(y)}>
              {String(y)}
            </Chip>
          ))}
        </XStack>
      ) : null}
      {noLogs ? (
        <EmptyState title="Nothing logged yet.">
          {isOwn ? "Log something and your stats start here." : undefined}
        </EmptyState>
      ) : (
        <>
          <XStack gap={12}>
            <StatTile value={String(stats.films)} label="Films" />
            <StatTile value={String(stats.shows)} label="Shows" />
            <StatTile value={stats.hours} label="Watched" />
          </XStack>
          {hasRatings ? (
            <Section title={ratingsTitle}>
              <RatingHistogram counts={stats.ratingCounts} />
            </Section>
          ) : null}
          {stats.genres.length > 0 ? (
            <Section title="Top genres">
              <BarList items={stats.genres} />
            </Section>
          ) : null}
          {stats.actors.length > 0 ? (
            <Section title="Favorite actors">
              <BarList items={stats.actors} />
            </Section>
          ) : null}
          {stats.directors.length > 0 ? (
            <Section title="Favorite directors">
              <BarList items={stats.directors} />
            </Section>
          ) : null}
          {hasMovieTv ? (
            <Section title="Movies vs TV">
              <BarList items={stats.movieTv} />
              <Text
                color="$textMuted"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.caption}
                lineHeight={textLineHeight(16)}
              >
                Hours watched
              </Text>
            </Section>
          ) : null}
          {hasMonths ? (
            <Section title="Month by month">
              <MonthBars counts={stats.months as number[]} />
            </Section>
          ) : null}
        </>
      )}
    </YStack>
  );
}

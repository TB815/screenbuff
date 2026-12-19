import { Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { BarList, type BarListItem } from "./BarList";
import { Body } from "./Body";
import { StatsSection } from "./StatsSection";
import { StatTile } from "./StatTile";

/** Names already in words; build it from SupporterStats with moreStatsView in @screenbuff/db. */
export interface MoreStatsData {
  /** "1990s", most logged first. */
  decades: BarListItem[];
  countries: BarListItem[];
  languages: BarListItem[];
  rewatches: { count: number; titles: { name: string; count: number }[] };
  /** In any order; shown newest first. */
  years: { year: number; films: number; shows: number }[];
  /** Average ratings on the same titles; null when nobody else rated them. */
  vsEveryone: { mine: number | null; everyone: number | null; titles: number };
  /** Seven counts, Monday first. */
  weekdays: number[];
}

export interface MoreStatsProps {
  stats: MoreStatsData;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** A name on the left and words on the right. */
function Line({ name, detail }: { name: string; detail: string }) {
  return (
    <XStack justifyContent="space-between" gap={12}>
      <Body flex={1} minWidth={0} fontWeight={fontWeight.medium}>
        {name}
      </Body>
      <Body color="$textMuted" flexShrink={0}>
        {detail}
      </Body>
    </XStack>
  );
}

/** The supporters' extra stats, under the free ones. A section with nothing in it is left out. */
export function MoreStats({ stats }: MoreStatsProps) {
  const { decades, countries, languages, rewatches, years, vsEveryone, weekdays } = stats;
  const { mine, everyone } = vsEveryone;
  const most = Math.max(0, ...weekdays);
  const busiest = weekdays.indexOf(most);
  const hasVs = mine !== null && everyone !== null;
  const empty =
    decades.length + countries.length + languages.length + years.length === 0 &&
    rewatches.count === 0 &&
    !hasVs &&
    most === 0;
  if (empty) return null;

  return (
    <YStack role="region" aria-label="More stats" gap={12} paddingTop={20}>
      <Text
        role="heading"
        color="$text"
        fontFamily={fontFamilies.display}
        fontWeight={fontWeight.bold}
        fontSize={fontSize.heading}
        lineHeight={textLineHeight(24)}
      >
        More stats
      </Text>
      {decades.length > 0 ? (
        <StatsSection title="Favorite decades">
          <BarList items={decades} />
        </StatsSection>
      ) : null}
      {countries.length > 0 ? (
        <StatsSection title="Countries">
          <BarList items={countries} />
        </StatsSection>
      ) : null}
      {languages.length > 0 ? (
        <StatsSection title="Languages">
          <BarList items={languages} />
        </StatsSection>
      ) : null}
      {rewatches.count > 0 ? (
        <StatsSection title="Rewatches">
          <Body>{plural(rewatches.count, "rewatch", "rewatches")}</Body>
          {rewatches.titles.map((t, i) => (
            <Line key={i} name={t.name} detail={plural(t.count, "time", "times")} />
          ))}
        </StatsSection>
      ) : null}
      {years.length > 0 ? (
        <StatsSection title="Year by year">
          {[...years]
            .sort((a, b) => b.year - a.year)
            .map((y) => (
              <Line
                key={y.year}
                name={String(y.year)}
                detail={`${plural(y.films, "film", "films")}, ${plural(y.shows, "show", "shows")}`}
              />
            ))}
        </StatsSection>
      ) : null}
      {hasVs ? (
        <StatsSection title="You vs everyone">
          <XStack gap={12}>
            <StatTile value={mine.toFixed(2)} label="You" tone="accent" />
            <StatTile value={everyone.toFixed(2)} label="Everyone" />
          </XStack>
          <Body color="$textMuted" fontSize={fontSize.caption} lineHeight={textLineHeight(16)}>
            {`Across ${plural(vsEveryone.titles, "title", "titles")} other people rated too`}
          </Body>
        </StatsSection>
      ) : null}
      {most > 0 ? (
        <StatsSection title="Busiest day">
          <Body>{WEEKDAYS[busiest]}</Body>
          <View role="img" aria-label={`Logs per day of the week, most on ${WEEKDAYS[busiest]}`}>
            <BarList
              items={WEEKDAYS.map((day, i) => ({
                label: day.slice(0, 3),
                value: weekdays[i] ?? 0,
              }))}
              highlight={busiest}
            />
          </View>
        </StatsSection>
      ) : null}
    </YStack>
  );
}

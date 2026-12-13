import { Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";

export interface RecsCounts {
  shown: number;
  tapped: number;
  not_interested: number;
  already_seen: number;
  wins: number;
  misses: number;
  still_open: number;
}
export interface RecsWindows {
  "30": RecsCounts;
  "90": RecsCounts;
}
export interface RecsStatsPanelProps {
  stats: { safe: RecsWindows; bold: RecsWindows };
  /** Formats the win rate (the shared helper returns "—" when nothing is decided). */
  winRate: (s: RecsCounts) => string;
}

const COLUMNS = ["Win rate", "Shown", "Tapped", "Not interested", "Already seen", "Still open"];
const WINDOWS = [
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
] as const;

function Cell({ children, head, first }: { children: string; head?: boolean; first?: boolean }) {
  return (
    <Text
      role={head ? "columnheader" : "cell"}
      flex={first ? 1.4 : 1}
      flexBasis={0}
      minWidth={first ? 96 : 56}
      color={head ? "$textMuted" : "$text"}
      fontFamily={fontFamilies.ui}
      fontWeight={head ? fontWeight.semibold : fontWeight.regular}
      fontSize={fontSize.caption}
      lineHeight={textLineHeight(16)}
    >
      {children}
    </Text>
  );
}

function Section({ title, windows, winRate }: { title: string; windows: RecsWindows; winRate: (s: RecsCounts) => string }) {
  return (
    <YStack gap={8} role="table" aria-label={title}>
      <Text
        role="heading"
        color="$text"
        fontFamily={fontFamilies.display}
        fontWeight={fontWeight.bold}
        fontSize={fontSize.heading}
        lineHeight={textLineHeight(24)}
      >
        {title}
      </Text>
      <XStack role="row" gap={8} flexWrap="wrap">
        <Cell head first>
          {" "}
        </Cell>
        {COLUMNS.map((c) => (
          <Cell key={c} head>
            {c}
          </Cell>
        ))}
      </XStack>
      {WINDOWS.map((w) => {
        const s = windows[w.key];
        return (
          <XStack key={w.key} role="row" gap={8} flexWrap="wrap">
            <Cell first>{w.label}</Cell>
            <Cell>{winRate(s)}</Cell>
            <Cell>{String(s.shown)}</Cell>
            <Cell>{String(s.tapped)}</Cell>
            <Cell>{String(s.not_interested)}</Cell>
            <Cell>{String(s.already_seen)}</Cell>
            <Cell>{String(s.still_open)}</Cell>
          </XStack>
        );
      })}
    </YStack>
  );
}

/** How well the picks are doing: safe and bold, last 30 and 90 days. Staff only. */
export function RecsStatsPanel({ stats, winRate }: RecsStatsPanelProps) {
  return (
    <YStack gap={24}>
      <Section title="Safe picks" windows={stats.safe} winRate={winRate} />
      <Section title="Bold picks" windows={stats.bold} winRate={winRate} />
    </YStack>
  );
}

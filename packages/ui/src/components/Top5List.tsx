import { Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { HeldNote, type HeldNotes } from "./HeldNote";
import { RankNumeral } from "./RankNumeral";

/** "S2 E7" from season 2, episode 7. */
export function episodeCode(season: number, episode: number): string {
  return `S${season} E${episode}`;
}

export interface Top5ListProps {
  /** Show title for the header. */
  show: string;
  episodes: { title: string; code: string; note?: string | null; notes?: HeldNotes }[];
}

/** A person's ranked Top 5 episodes: fat tilted numbers, #1 in marigold. */
export function Top5List({ show, episodes }: Top5ListProps) {
  return (
    <YStack
      role="region"
      aria-label={`Top 5 episodes, ${show}`}
      gap={10}
      padding={16}
      borderRadius={radius.lg}
      backgroundColor="$surface1"
    >
      <Text
        color="$textMuted"
        fontFamily={fontFamilies.mono}
        fontSize={fontSize.label}
        lineHeight={textLineHeight(14)}
        letterSpacing={1}
        textTransform="uppercase"
      >
        {`Top 5 episodes · ${show}`}
      </Text>
      {episodes.slice(0, 5).map((ep, i) => (
        <XStack key={`${ep.code}-${ep.title}`} gap={14} alignItems="center" minHeight={44}>
          <RankNumeral rank={i + 1} />
          <YStack flex={1} minWidth={0}>
            <Text
              color="$text"
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.body}
              lineHeight={textLineHeight(20)}
              fontWeight={i === 0 ? fontWeight.semibold : fontWeight.medium}
            >
              {ep.title}
            </Text>
            {ep.note ? (
              <Text
                color="$textMuted"
                fontFamily={fontFamilies.review}
                fontStyle="italic"
                fontSize={fontSize.reviewSm}
                lineHeight={textLineHeight(21)}
              >
                {ep.note}
              </Text>
            ) : null}
            <HeldNote notes={ep.notes} />
          </YStack>
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.mono}
            fontSize={11}
            lineHeight={textLineHeight(14)}
          >
            {ep.code}
          </Text>
        </XStack>
      ))}
    </YStack>
  );
}

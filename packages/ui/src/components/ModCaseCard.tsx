import { Button as TamaguiButton, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";

export interface ModCaseCardProps {
  /** The reported text, already shortened. */
  preview: string;
  /** The label of the most serious reason, e.g. "Harassment or hate". */
  topReason: string;
  reportCount: number;
  /** Where the case came from when nobody reported it ("Automatic check"): shown in place of the count. */
  source?: string;
  /** An automatic note about the case, e.g. "Claude thinks: ...". */
  note?: string | null;
  /** The author's username, without the @. Left out when the case is about no one. */
  username?: string;
  /** Left out when the queue does not know it. */
  strikes?: number;
  onPress: () => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** One row in the moderation queue: what was reported, why, how many people, and who wrote it. */
export function ModCaseCard({
  preview,
  topReason,
  reportCount,
  source,
  note,
  username,
  strikes,
  onPress,
}: ModCaseCardProps) {
  const reports = source ?? plural(reportCount, "report");
  const strikeText = strikes === undefined ? null : plural(strikes, "strike");
  const small = {
    color: "$textMuted",
    fontFamily: fontFamilies.ui,
    fontSize: fontSize.caption,
    lineHeight: textLineHeight(16),
  } as const;
  return (
    <TamaguiButton
      role="button"
      aria-label={`${topReason}, ${reports}${username ? `, @${username}` : ""}${strikeText ? `, ${strikeText}` : ""}: ${preview}${note ? `. ${note}` : ""}`}
      onPress={onPress}
      width="100%"
      minHeight={layout.tapMin}
      height="auto"
      padding={16}
      flexDirection="column"
      alignItems="stretch"
      justifyContent="flex-start"
      gap={10}
      borderWidth={0}
      borderRadius={radius.lg}
      backgroundColor={{ default: "$surface1", hover: "$surface2" }}
      cursor="pointer"
      {...focusRing}
    >
      <Text
        color="$text"
        fontFamily={fontFamilies.review}
        fontSize={fontSize.body}
        lineHeight={textLineHeight(22)}
        numberOfLines={3}
      >
        {preview}
      </Text>
      <XStack alignItems="center" flexWrap="wrap" columnGap={10} rowGap={6}>
        <XStack
          paddingHorizontal={8}
          height={24}
          alignItems="center"
          borderRadius={radius.pill}
          backgroundColor="$accentSoft"
        >
          <Text
            color="$accent"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.caption}
            lineHeight={textLineHeight(16)}
            fontWeight={fontWeight.semibold}
          >
            {topReason}
          </Text>
        </XStack>
        <Text {...small}>{reports}</Text>
      </XStack>
      {note ? (
        <Text {...small} color="$textSoft">
          {note}
        </Text>
      ) : null}
      {username ? (
        <YStack>
          <XStack gap={10} flexWrap="wrap">
            <Text {...small} color="$textSoft" fontWeight={fontWeight.semibold}>
              {`@${username}`}
            </Text>
            {strikeText ? <Text {...small}>{strikeText}</Text> : null}
          </XStack>
        </YStack>
      ) : null}
    </TamaguiButton>
  );
}

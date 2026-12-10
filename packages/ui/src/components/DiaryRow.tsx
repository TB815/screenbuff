import { Button as TamaguiButton, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { starCount } from "../ratingText";
import { fontSize, fontWeight } from "../tokens";
import { Badge } from "./Badge";
import { focusRing } from "./focus";
import { Icon } from "./Icon";
import { RatingDisplay } from "./RatingDisplay";

export interface DiaryRowProps {
  /** Day of the month, e.g. "14". */
  day: string;
  /** e.g. "Sat". */
  weekday: string;
  title: string;
  kind: "film" | "tv";
  rating: number | null;
  rewatch?: boolean;
  review?: boolean;
  /** Shows the dashed "Imported" badge. */
  imported?: boolean;
  onPress?: () => void;
}

const frame = {
  alignItems: "center",
  gap: 14,
  minHeight: 64,
  paddingVertical: 8,
  borderBottomWidth: 1,
  borderBottomColor: "$border",
} as const;

/** One line of the diary: big day number, title with FILM / TV tag, rating, rewatch and review marks. */
export function DiaryRow({
  day,
  weekday,
  title,
  kind,
  rating,
  rewatch,
  review,
  imported = false,
  onPress,
}: DiaryRowProps) {
  const content = (
    <>
      <YStack width={40} flexShrink={0} alignItems="center">
        <Text
          color="$text"
          fontFamily={fontFamilies.fat}
          fontSize={28}
          lineHeight={textLineHeight(28)}
        >
          {day}
        </Text>
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.mono}
          fontSize={fontSize.label}
          lineHeight={textLineHeight(14)}
          letterSpacing={1}
          textTransform="uppercase"
          marginTop={3}
        >
          {weekday}
        </Text>
      </YStack>
      <YStack flex={1} minWidth={0} gap={4}>
        <Text
          color="$text"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(20)}
          fontWeight={fontWeight.semibold}
        >
          {title}
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.mono}
            fontSize={fontSize.label}
            letterSpacing={1}
          >
            {kind === "tv" ? "  TV" : "  FILM"}
          </Text>
        </Text>
        {rating != null ? <RatingDisplay value={rating} size={14} /> : null}
      </YStack>
      {imported ? <Badge kind="imported" /> : null}
      <XStack gap={8} alignItems="center">
        {rewatch ? <Icon name="repeat" size={16} color="$textMuted" label="Rewatch" /> : null}
        {review ? <Icon name="align-left" size={16} color="$textMuted" label="Has review" /> : null}
      </XStack>
    </>
  );
  if (!onPress) {
    return <XStack {...frame}>{content}</XStack>;
  }
  return (
    <TamaguiButton
      role="button"
      aria-label={[
        title,
        kind === "tv" ? "TV" : "film",
        `${weekday} ${day}`,
        rating == null ? "not rated" : `rated ${starCount(rating)} out of 5`,
        rewatch ? "rewatch" : null,
        review ? "has review" : null,
        imported ? "imported" : null,
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      flexDirection="row"
      justifyContent="flex-start"
      width="100%"
      height="auto"
      paddingHorizontal={0}
      borderWidth={0}
      borderRadius={0}
      backgroundColor="transparent"
      cursor="pointer"
      {...focusRing}
      {...frame}
    >
      {content}
    </TamaguiButton>
  );
}

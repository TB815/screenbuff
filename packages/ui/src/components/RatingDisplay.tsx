import { Text, View, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { starCount } from "../ratingText";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { StarRow } from "./StarRow";

export interface RatingDisplayProps {
  /** 0.5 to 5 in half steps (community averages may be any decimal). Null means not rated. */
  value: number | null;
  /** Show the number next to the stars, so a rating never relies on colour alone. */
  showValue?: boolean;
  /** Trailing text, e.g. "12k ratings". */
  count?: string;
  /** Star size in points: 14 compact, 18 default, 24 hero. */
  size?: number;
}

/** Read-only half-star rating in the rating color, with an optional number and count. */
export function RatingDisplay({ value, showValue, count, size = 18 }: RatingDisplayProps) {
  const text = [showValue && value != null ? value.toFixed(1) : null, count]
    .filter(Boolean)
    .join(" · ");
  return (
    <XStack alignItems="center" gap={8}>
      <View
        role="img"
        aria-label={value == null ? "Not rated yet" : `Rated ${starCount(value)} out of 5`}
      >
        <StarRow value={value} size={size} />
      </View>
      {text ? (
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.medium}
        >
          {text}
        </Text>
      ) : null}
    </XStack>
  );
}

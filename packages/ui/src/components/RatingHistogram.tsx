import { Text, View, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { starsText } from "../ratingText";
import { fontWeight, radius } from "../tokens";

export interface RatingHistogramProps {
  /** Ten counts, for 0.5 through 5.0 stars. */
  counts: number[];
}

const BAR_AREA = 88;
const MIN_BAR = 4;

/** Ten bars for 0.5 to 5 stars. The most common rating is drawn in the rating color. */
export function RatingHistogram({ counts }: RatingHistogramProps) {
  const max = Math.max(0, ...counts);
  const top = max > 0 ? counts.indexOf(max) : -1;
  const label = top < 0 ? "No ratings yet" : `Ratings: most common is ${starsText((top + 1) / 2)}`;
  return (
    <View role="img" aria-label={label}>
      <XStack alignItems="flex-end" gap={4} height={BAR_AREA}>
        {counts.map((count, i) => (
          <View
            key={i}
            flex={1}
            height={Math.max(MIN_BAR, max > 0 ? (count / max) * BAR_AREA : 0)}
            borderRadius={radius.xs}
            backgroundColor={i === top ? "$rating" : "$accent"}
            testID={i === top ? `histogram-top-${i + 1}` : undefined}
          />
        ))}
      </XStack>
      <XStack justifyContent="space-between" marginTop={6} aria-hidden>
        {["0.5", "5.0"].map((t) => (
          <Text
            key={t}
            color="$textMuted"
            fontFamily={fontFamilies.mono}
            fontSize={11}
            fontWeight={fontWeight.medium}
          >
            {t}
          </Text>
        ))}
      </XStack>
    </View>
  );
}

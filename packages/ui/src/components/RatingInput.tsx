import { Platform } from "react-native";
import { Text, View, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { starsText } from "../ratingText";
import { textLineHeight } from "../textLineHeight";
import { focusRing } from "./focus";
import { StarRow, starRowWidth } from "./StarRow";

const STEP = 0.5;
const MIN = 0.5;
const MAX = 5;
const GAP = 4;

/**
 * Rounds to the nearest half star and keeps the result between 0.5 and 5.
 * Mirrors `clampRating` in @screenbuff/db; copied here so the UI package doesn't depend on the data layer.
 */
function clampHalfStar(n: number): number {
  const rounded = Math.round(n * 2) / 2;
  return Math.min(MAX, Math.max(MIN, rounded));
}

/** The half star under a touch `x` points from the left edge of a row `width` points wide. */
export function ratingFromPosition(x: number, width: number): number {
  if (width <= 0) return MIN;
  // ceil: touching any part of a half star's slice picks that half star.
  return clampHalfStar(Math.ceil((x / width) * 10) / 2);
}

export interface RatingInputProps {
  /** Null when unrated. */
  value: number | null;
  onChange: (value: number) => void;
  /** Star size in points. 40 is comfortable by thumb. */
  size?: number;
}

/**
 * Half-star rating: tap or drag across the stars, or use the arrow keys (web) or the
 * increment/decrement screen-reader actions (phones). Shows the value as a fat tilted numeral.
 */
export function RatingInput({ value, onChange, size = 40 }: RatingInputProps) {
  const width = starRowWidth(size, GAP);
  const step = (direction: 1 | -1) => onChange(clampHalfStar((value ?? 0) + direction * STEP));
  const pick = (x: number) => {
    const next = ratingFromPosition(x, width);
    if (next !== value) onChange(next);
  };
  const touch = (e: { nativeEvent: { locationX: number } }) => pick(e.nativeEvent.locationX);

  const onKeyDown = (e: { key: string; preventDefault?: () => void }) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") step(1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") step(-1);
    else return;
    e.preventDefault?.();
  };

  // Phone screen readers: the "adjustable" role, with swipe up/down to step. The web uses role="slider" and the arrow keys.
  const nativeA11y =
    Platform.OS === "web"
      ? {}
      : {
          accessibilityRole: "adjustable" as const,
          accessibilityActions: [{ name: "increment" }, { name: "decrement" }],
          onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
            if (e.nativeEvent.actionName === "increment") step(1);
            if (e.nativeEvent.actionName === "decrement") step(-1);
          },
        };

  return (
    <XStack alignItems="center" gap={14}>
      <View
        role="slider"
        {...nativeA11y}
        aria-label="Your rating"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value == null ? "Not rated yet" : starsText(value)}
        accessible
        tabIndex={0}
        onKeyDown={onKeyDown}
        // Stars ignore touches themselves so locationX is measured from this row.
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={touch}
        onResponderMove={touch}
        width={width}
        cursor="pointer"
        {...focusRing}
        borderRadius={4}
      >
        <View pointerEvents="none">
          <StarRow value={value} size={size} gap={GAP} />
        </View>
      </View>
      <Text
        aria-hidden
        color={value ? "$text" : "$textMuted"}
        fontFamily={fontFamilies.fat}
        fontSize={Math.round(size * 0.8)}
        lineHeight={textLineHeight(Math.round(size * 0.8))}
        minWidth={size * 1.1}
        transform={[{ rotate: "-4deg" }]}
      >
        {value ? value.toFixed(1) : "–"}
      </Text>
    </XStack>
  );
}

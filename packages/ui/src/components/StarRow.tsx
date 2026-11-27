import { Star } from "lucide-react-native";
import { View, XStack } from "tamagui";
import { useThemeColor } from "./themeColor";

const GAP = 2;

/** Width in points of a row of five stars; the rating input needs it to turn a touch into a value. */
export function starRowWidth(size: number, gap = GAP): number {
  return size * 5 + gap * 4;
}

export interface StarRowProps {
  /** 0 to 5; decimals are fine (community averages). Null or 0 draws five empty stars. */
  value: number | null;
  size: number;
  gap?: number;
}

/**
 * Five stars, filled up to `value`. Each star is its own fixed-size box and the partly-filled one
 * is clipped, so half stars are exact on every platform (no font glyph widths involved).
 */
export function StarRow({ value, size, gap = GAP }: StarRowProps) {
  const filled = useThemeColor("$rating");
  const empty = useThemeColor("$ratingEmpty");
  const v = value ?? 0;
  return (
    <XStack gap={gap} alignItems="center">
      {[0, 1, 2, 3, 4].map((i) => {
        const fraction = Math.min(1, Math.max(0, v - i));
        return (
          // position="relative": the gold overlay below is placed against this star's box. Phones
          // do that by default; on the web, without it the overlay lands on some far-off parent.
          <View key={i} position="relative" width={size} height={size}>
            <Star size={size} color={empty} fill={empty} strokeWidth={1.5} />
            {fraction > 0 ? (
              <View
                position="absolute"
                top={0}
                left={0}
                height={size}
                width={size * fraction}
                overflow="hidden"
              >
                <Star size={size} color={filled} fill={filled} strokeWidth={1.5} />
              </View>
            ) : null}
          </View>
        );
      })}
    </XStack>
  );
}

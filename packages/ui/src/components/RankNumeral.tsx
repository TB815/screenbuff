import { Platform } from "react-native";
import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";

const TILTS = [-6, 4, -3, 5, -4] as const;

// Phones: long lists reach 500, so longer numbers are drawn smaller to fit beside the title.
const DIGIT_SCALE = [1, 0.55, 0.45] as const;

/** The big tilted Top 5 number. #1 is marigold, the rest accent; empty slots are muted. */
export function RankNumeral({
  rank,
  size = 44,
  empty = false,
  label = true,
}: {
  rank: number;
  size?: number;
  empty?: boolean;
  /** Gives it the spoken name "Number 3". */
  label?: boolean;
}) {
  const long = Platform.OS !== "web" && rank >= 10;
  const drawn = long ? Math.round(size * DIGIT_SCALE[Math.min(String(rank).length, 3) - 1]!) : size;
  const box = Math.round(size * 0.77);
  return (
    <Text
      role={label ? "img" : undefined}
      aria-label={label ? `Number ${rank}` : undefined}
      aria-hidden={label ? undefined : true}
      // A long number may be a little wider than the box, but never wraps.
      {...(long ? { minWidth: box, numberOfLines: 1 } : { width: box })}
      flexShrink={0}
      textAlign="center"
      fontFamily={fontFamilies.fat}
      fontSize={drawn}
      lineHeight={textLineHeight(size)}
      color={empty ? "$surface3" : rank === 1 ? "$sticker" : "$accent"}
      transform={[{ rotate: `${TILTS[(rank - 1) % 5]}deg` }]}
    >
      {rank}
    </Text>
  );
}

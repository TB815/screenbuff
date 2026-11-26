import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";

const TILTS = [-6, 4, -3, 5, -4] as const;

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
  return (
    <Text
      role={label ? "img" : undefined}
      aria-label={label ? `Number ${rank}` : undefined}
      aria-hidden={label ? undefined : true}
      width={Math.round(size * 0.77)}
      flexShrink={0}
      textAlign="center"
      fontFamily={fontFamilies.fat}
      fontSize={size}
      lineHeight={textLineHeight(size)}
      color={empty ? "$surface3" : rank === 1 ? "$sticker" : "$accent"}
      transform={[{ rotate: `${TILTS[(rank - 1) % 5]}deg` }]}
    >
      {rank}
    </Text>
  );
}

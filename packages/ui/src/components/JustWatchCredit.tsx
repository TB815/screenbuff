import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize } from "../tokens";

export const JUSTWATCH_CREDIT = "Where to watch: data from JustWatch.";

/** The credit JustWatch requires, shown under every picks row. */
export function JustWatchCredit() {
  return (
    <Text
      color="$textMuted"
      fontFamily={fontFamilies.ui}
      fontSize={fontSize.caption}
      lineHeight={textLineHeight(16)}
    >
      {JUSTWATCH_CREDIT}
    </Text>
  );
}

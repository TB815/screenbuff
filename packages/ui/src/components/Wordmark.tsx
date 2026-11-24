import { APP_NAME } from "@screenbuff/config";
import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize } from "../tokens";

export interface WordmarkProps {
  size?: number;
}

/** The app name in lowercase Bagel Fat One, tilted -3deg, in the accent color. */
export function Wordmark({ size = fontSize.fatMd }: WordmarkProps) {
  const name = APP_NAME.toLowerCase();
  return (
    <Text
      role="heading"
      aria-label={name}
      color="$accent"
      fontFamily={fontFamilies.fat}
      fontSize={size}
      lineHeight={textLineHeight(Math.round(size * 1.05))}
      transform={[{ rotate: "-3deg" }]}
    >
      {name}
    </Text>
  );
}

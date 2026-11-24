import type { ComponentProps } from "react";
import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, lineHeight } from "../tokens";

export type BodyProps = ComponentProps<typeof Text>;

/** Figtree 15/1.5, the default UI and body text. */
export function Body(props: BodyProps) {
  return (
    <Text
      color="$text"
      fontFamily={fontFamilies.ui}
      fontSize={fontSize.body}
      lineHeight={textLineHeight(Math.round(fontSize.body * lineHeight.body))}
      fontWeight={fontWeight.regular}
      {...props}
    />
  );
}

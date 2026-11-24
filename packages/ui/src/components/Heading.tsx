import type { ComponentProps } from "react";
import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { fontSize, fontWeight, lineHeight } from "../tokens";

export type HeadingProps = ComponentProps<typeof Text>;

/** Gabarito, tight tracking. Titles and headings only. */
export function Heading(props: HeadingProps) {
  return (
    <Text
      accessibilityRole="header"
      color="$text"
      fontFamily={fontFamilies.display}
      fontSize={fontSize.title}
      lineHeight={Math.round(fontSize.title * lineHeight.snug)}
      fontWeight={fontWeight.bold}
      letterSpacing={-0.02 * fontSize.title}
      {...props}
    />
  );
}

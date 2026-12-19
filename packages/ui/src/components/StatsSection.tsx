import type { ReactNode } from "react";
import { Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";

/** One titled card on the Stats tab. */
export function StatsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View backgroundColor="$surface1" borderRadius={radius.lg} padding={16} gap={14}>
      <Text
        role="heading"
        color="$text"
        fontFamily={fontFamilies.display}
        fontSize={fontSize.subheading}
        lineHeight={textLineHeight(22)}
        fontWeight={fontWeight.bold}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

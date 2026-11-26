import type { ReactNode } from "react";
import { Text, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";

export interface EmptyStateProps {
  /** The big tilted character: "0" for empty, "!" for errors and offline. */
  glyph?: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

/** A friendly empty or error state around one big tilted glyph. Say what to do next in one sentence. */
export function EmptyState({ glyph = "0", title, children, action }: EmptyStateProps) {
  return (
    <YStack alignItems="center" gap={8} paddingVertical={32} paddingHorizontal={24}>
      <Text
        aria-hidden
        color="$surface3"
        fontFamily={fontFamilies.fat}
        fontSize={fontSize.fatXl}
        lineHeight={textLineHeight(fontSize.fatXl)}
        transform={[{ rotate: "-6deg" }]}
      >
        {glyph}
      </Text>
      <Text
        role="heading"
        color="$text"
        textAlign="center"
        fontFamily={fontFamilies.display}
        fontSize={fontSize.heading}
        lineHeight={textLineHeight(24)}
        fontWeight={fontWeight.bold}
        marginTop={4}
      >
        {title}
      </Text>
      {children ? (
        <Body color="$textMuted" textAlign="center" maxWidth={280}>
          {children}
        </Body>
      ) : null}
      {action ? <YStack marginTop={12}>{action}</YStack> : null}
    </YStack>
  );
}

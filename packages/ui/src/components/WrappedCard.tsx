import type { ReactNode } from "react";
import { Text, View, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontWeight, radius } from "../tokens";

export interface WrappedCardProps {
  /** Full-bleed panel colour. Alternate tones between panels. */
  tone?: "accent" | "sticker" | "surface";
  /** Mono overline, e.g. "Your 2026". */
  overline?: string;
  /** The big fat value: a number or one or two words. */
  value?: string;
  /** One sentence under the value. */
  label?: string;
  /** Optional sticker in the top-right corner. */
  sticker?: string;
  children?: ReactNode;
}

const TONES = {
  accent: { bg: "$accent", fg: "$onAccent" },
  sticker: { bg: "$sticker", fg: "$onSticker" },
  surface: { bg: "$surface1", fg: "$text" },
} as const;

/** One Wrapped panel: a mono overline, a big tilted value, a sentence, and an optional sticker. */
export function WrappedCard({
  tone = "accent",
  overline,
  value,
  label,
  sticker,
  children,
}: WrappedCardProps) {
  const t = TONES[tone];
  const len = (value ?? "").length;
  const size = len > 8 ? 40 : len > 5 ? 56 : len > 3 ? 72 : 112;
  return (
    <YStack
      flex={1}
      position="relative"
      justifyContent="center"
      gap={16}
      minHeight={360}
      padding={32}
      borderRadius={radius.xl}
      backgroundColor={t.bg}
      overflow="hidden"
    >
      {overline ? (
        <Text
          color={t.fg}
          fontFamily={fontFamilies.mono}
          fontSize={12}
          lineHeight={textLineHeight(16)}
          fontWeight={fontWeight.medium}
          letterSpacing={1.2}
          textTransform="uppercase"
        >
          {overline}
        </Text>
      ) : null}
      {value ? (
        <Text
          color={t.fg}
          fontFamily={fontFamilies.fat}
          fontSize={size}
          // Room above and below: the fat font draws past a tight line, and the tilt swings a corner down.
          lineHeight={textLineHeight(Math.round(size * 1.2))}
          paddingBottom={Math.round(size * 0.2)}
          numberOfLines={1}
          transform={[{ rotate: "-4deg" }]}
        >
          {value}
        </Text>
      ) : null}
      {label ? (
        <Text
          color={t.fg}
          fontFamily={fontFamilies.display}
          fontSize={28}
          lineHeight={textLineHeight(32)}
          fontWeight={fontWeight.bold}
          letterSpacing={-0.56}
        >
          {label}
        </Text>
      ) : null}
      {children}
      {sticker ? (
        <View
          position="absolute"
          right={24}
          top={28}
          paddingVertical={7}
          paddingHorizontal={12}
          borderRadius={radius.pill}
          backgroundColor={tone === "sticker" ? "$accent" : "$sticker"}
          transform={[{ rotate: "5deg" }]}
        >
          <Text
            color={tone === "sticker" ? "$onAccent" : "$onSticker"}
            fontFamily={fontFamilies.ui}
            fontSize={13}
            lineHeight={textLineHeight(16)}
            fontWeight={fontWeight.bold}
          >
            {sticker}
          </Text>
        </View>
      ) : null}
    </YStack>
  );
}

import type { ReactNode } from "react";
import { Button as TamaguiButton, Text, View, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { focusRing } from "./focus";

export interface CoachMarkProps {
  title: string;
  children: ReactNode;
  onDismiss(): void;
}

/** A one-time tip bubble in the accent colour with a "Got it" button. */
export function CoachMark({ title, children, onDismiss }: CoachMarkProps) {
  return (
    <YStack
      role="note"
      maxWidth={300}
      padding={16}
      borderRadius={radius.lg}
      backgroundColor="$accent"
    >
      <View
        aria-hidden
        position="absolute"
        top={-6}
        left={28}
        width={14}
        height={14}
        borderRadius={2}
        backgroundColor="$accent"
        transform={[{ rotate: "45deg" }]}
      />
      <Text
        color="$onAccent"
        fontFamily={fontFamilies.display}
        fontWeight={fontWeight.bold}
        fontSize={fontSize.subheading}
        lineHeight={textLineHeight(20)}
      >
        {title}
      </Text>
      <Text
        color="$onAccent"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.bodySm + 1}
        lineHeight={textLineHeight(20)}
        marginTop={4}
      >
        {children}
      </Text>
      <TamaguiButton
        role="button"
        aria-label="Dismiss tip"
        onPress={onDismiss}
        alignSelf="flex-start"
        marginTop={12}
        minHeight={44}
        paddingHorizontal={14}
        borderWidth={0}
        borderRadius={radius.md}
        backgroundColor="$onAccent"
        cursor="pointer"
        {...focusRing}
      >
        <Text
          color="$accent"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.bold}
        >
          Got it
        </Text>
      </TamaguiButton>
    </YStack>
  );
}

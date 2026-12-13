import type { ReactNode } from "react";
import { ScrollView, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { JustWatchCredit } from "./JustWatchCredit";
import { PickCard, type PickCardProps } from "./PickCard";

export interface PickRowProps {
  heading: string;
  intro?: string;
  items: (PickCardProps & { key: string })[];
  /** The bolder link ("Want something bolder?"), shown under the cards. */
  footer?: ReactNode;
}

/** A heading over a horizontal scroll of pick cards, then the footer link and the JustWatch credit. */
export function PickRow({ heading, intro, items, footer }: PickRowProps) {
  return (
    <YStack gap={12}>
      <Text
        role="heading"
        color="$text"
        fontFamily={fontFamilies.display}
        fontWeight={fontWeight.bold}
        fontSize={fontSize.heading}
        lineHeight={textLineHeight(24)}
      >
        {heading}
      </Text>
      {intro ? <Body color="$textMuted">{intro}</Body> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <XStack gap={12} alignItems="flex-start">
          {items.map(({ key, ...card }) => (
            <PickCard key={key} {...card} />
          ))}
        </XStack>
      </ScrollView>
      {footer}
      <JustWatchCredit />
    </YStack>
  );
}

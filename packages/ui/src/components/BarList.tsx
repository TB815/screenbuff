import { Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";

export interface BarListItem {
  label: string;
  value: number;
}

export interface BarListProps {
  /** Sorted largest first, unless `highlight` says which is largest. */
  items: BarListItem[];
  /** The marigold bar (the first by default). */
  highlight?: number;
}

/** Horizontal bars with the label on the left and the count on the right. */
export function BarList({ items, highlight = 0 }: BarListProps) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <YStack gap={10}>
      {items.map((item, i) => (
        <XStack key={`${i}-${item.label}`} alignItems="center" gap={12}>
          <Text
            width={84}
            flexShrink={0}
            numberOfLines={1}
            color="$text"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.bodySm}
            lineHeight={textLineHeight(18)}
            fontWeight={fontWeight.medium}
          >
            {item.label}
          </Text>
          <View flex={1} height={10} borderRadius={5} backgroundColor="$surface3" overflow="hidden">
            <View
              height={10}
              borderRadius={5}
              width={`${Math.max(0, Math.min(100, (item.value / max) * 100))}%`}
              backgroundColor={i === highlight ? "$sticker" : "$accent"}
            />
          </View>
          <Text
            width={32}
            flexShrink={0}
            textAlign="right"
            color="$textMuted"
            fontFamily={fontFamilies.mono}
            fontSize={11}
            lineHeight={textLineHeight(14)}
            fontWeight={fontWeight.medium}
          >
            {item.value}
          </Text>
        </XStack>
      ))}
    </YStack>
  );
}

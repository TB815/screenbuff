import { ScrollView, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Poster } from "./Poster";

export interface PosterRowProps {
  title: string;
  items: {
    key: string;
    title: string;
    kind: "film" | "tv";
    imageUrl?: string | null;
    onPress?: () => void;
  }[];
}

/** A section heading over a horizontal scroll of posters. */
export function PosterRow({ title, items }: PosterRowProps) {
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
        {title}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <XStack gap={12}>
          {items.map((it) => (
            <Poster
              key={it.key}
              title={it.title}
              kind={it.kind}
              imageUrl={it.imageUrl}
              size="md"
              onPress={it.onPress}
            />
          ))}
        </XStack>
      </ScrollView>
    </YStack>
  );
}

import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, radius } from "../tokens";
import { focusRing } from "./focus";
import { MiniPoster } from "./MiniPoster";

export interface ListCardProps {
  title: string;
  /** e.g. "by Leo". */
  by?: string;
  count: number;
  /** Poster image URLs, null where a title has none. Up to the first 4 are drawn. */
  posters: (string | null)[];
  onPress?: () => void;
}

const TILTS = [-4, 2, -2, 4] as const;

/** A user-made list: a fanned stack of up to four posters, the title, and the count. */
export function ListCard({ title, by, count, posters, onPress }: ListCardProps) {
  const countText = count === 1 ? "1 title" : `${count} titles`;
  const label = [title, by, countText].filter(Boolean).join(", ");
  const content = (
    <>
      <XStack flexShrink={0} paddingLeft={14} minWidth={44}>
        {posters.slice(0, 4).map((url, i) => (
          <View
            key={i}
            testID="list-card-poster"
            marginLeft={-14}
            borderRadius={radius.sm}
            // A ring in the card colour separates overlapping posters.
            borderWidth={2}
            borderColor="$surface1"
            transform={[{ rotate: `${TILTS[i]}deg` }]}
          >
            <MiniPoster url={url} letter={title} />
          </View>
        ))}
      </XStack>
      <YStack flex={1} minWidth={0} gap={4}>
        <Text
          color="$text"
          fontFamily={fontFamilies.display}
          fontWeight="700"
          fontSize={17}
          lineHeight={textLineHeight(21)}
        >
          {title}
        </Text>
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
        >
          {[by, countText].filter(Boolean).join(" · ")}
        </Text>
      </YStack>
    </>
  );
  const frame = {
    alignItems: "center",
    gap: 16,
    width: "100%",
    minHeight: 44,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: "$surface1",
  } as const;
  if (!onPress) {
    return (
      <XStack role="group" aria-label={label} {...frame}>
        {content}
      </XStack>
    );
  }
  return (
    <TamaguiButton
      role="button"
      aria-label={label}
      onPress={onPress}
      flexDirection="row"
      justifyContent="flex-start"
      height="auto"
      borderWidth={0}
      cursor="pointer"
      {...focusRing}
      {...frame}
    >
      {content}
    </TamaguiButton>
  );
}

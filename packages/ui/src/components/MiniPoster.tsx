import { Image } from "react-native";
import { Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontWeight, radius } from "../tokens";

// Same paper and ink as the full-size Poster placeholder.
const PAPER = "#E8DCC2";
const INK = "#171615";

/**
 * A small 2:3 poster for list cards and list rows. Real art when `url` is set; otherwise paper
 * with one big letter, so a missing image still looks designed. Decorative: the title is written beside it.
 */
export function MiniPoster({
  url,
  letter,
  width = 44,
  testID,
}: {
  url?: string | null;
  /** First letter of the title, drawn on the placeholder. */
  letter?: string;
  width?: number;
  testID?: string;
}) {
  const height = Math.round(width * 1.5);
  return (
    <View
      testID={testID}
      aria-hidden
      // The art is absolutely positioned inside; on the web a View is not a positioning box by default.
      position="relative"
      overflow="hidden"
      flexShrink={0}
      width={width}
      height={height}
      borderRadius={radius.xs}
      backgroundColor={PAPER}
      borderWidth={1}
      borderColor="rgba(23, 22, 21, 0.14)"
      alignItems="center"
      justifyContent="center"
    >
      {url ? (
        <Image
          source={{ uri: url }}
          accessible={false}
          style={{ position: "absolute", top: 0, left: 0, width, height }}
          resizeMode="cover"
        />
      ) : letter ? (
        <Text
          color={INK}
          fontFamily={fontFamilies.display}
          fontWeight={fontWeight.bold}
          fontSize={Math.round(width * 0.5)}
          lineHeight={textLineHeight(Math.round(width * 0.55))}
          textTransform="lowercase"
        >
          {letter.slice(0, 1)}
        </Text>
      ) : null}
    </View>
  );
}

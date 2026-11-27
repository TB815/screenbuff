import { Image } from "react-native";
import { Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontWeight, radius } from "../tokens";

/** A round profile picture, or the person's initials when there is none. Decorative: the name is always written beside it. */
export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <View
      aria-hidden
      width={size}
      height={size}
      flexShrink={0}
      borderRadius={radius.pill}
      overflow="hidden"
      backgroundColor="$surface3"
      alignItems="center"
      justifyContent="center"
    >
      {url ? (
        <Image
          source={{ uri: url }}
          accessible={false}
          style={{ width: size, height: size }}
          resizeMode="cover"
        />
      ) : (
        <Text
          color="$text"
          fontFamily={fontFamilies.display}
          fontWeight={fontWeight.bold}
          fontSize={Math.round(size * 0.38)}
          lineHeight={textLineHeight(Math.max(16, Math.round(size * 0.44)))}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

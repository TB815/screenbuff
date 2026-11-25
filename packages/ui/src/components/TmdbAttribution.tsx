import { Text, View, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";

export const TMDB_ATTRIBUTION =
  "This product uses the TMDB API but is not endorsed or certified by TMDB.";

/**
 * The attribution TMDB requires: its logo plus the exact sentence above.
 * TODO: replace the placeholder "TMDB" badge with the official logo SVG at
 * packages/ui/assets/tmdb.svg once the owner has approved downloading it.
 */
export function TmdbAttribution() {
  return (
    <XStack alignItems="center" gap={10}>
      <View
        aria-hidden
        paddingVertical={4}
        paddingHorizontal={8}
        borderRadius={radius.xs}
        backgroundColor="$surface3"
      >
        <Text
          color="$accent"
          fontFamily={fontFamilies.mono}
          fontWeight={fontWeight.bold}
          fontSize={fontSize.caption}
          lineHeight={textLineHeight(14)}
          letterSpacing={1}
        >
          TMDB
        </Text>
      </View>
      <Text
        flex={1}
        color="$textMuted"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.caption}
        lineHeight={textLineHeight(16)}
      >
        {TMDB_ATTRIBUTION}
      </Text>
    </XStack>
  );
}

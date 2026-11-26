import { Image } from "react-native";
import { Button as TamaguiButton, Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontWeight, radius } from "../tokens";
import { focusRing } from "./focus";

export interface PosterProps {
  title: string;
  /** Always shown as a text tag (FILM or TV), so the type never relies on colour. */
  kind: "film" | "tv";
  /** Real poster art. Without it a typographic placeholder is drawn. */
  imageUrl?: string | null;
  /** sm 88 (grids), md 120 (rows), lg 180 (hero). Height is always 1.5 times the width. */
  size?: "sm" | "md" | "lg";
  /** Degrees. Only the large hero poster tilts (-2 to 2); the other sizes ignore it. */
  tilt?: number;
  onPress?: () => void;
}

const WIDTHS = { sm: 88, md: 120, lg: 180 } as const;

// The placeholder's own paper and ink (design system Poster default). Real art supplies the rest of the colour.
const PLACEHOLDER_PAPER = "#E8DCC2";
const PLACEHOLDER_INK = "#171615";

/** A 2:3 poster card with a FILM / TV tag. Draws a typographic placeholder when there is no image. */
export function Poster({ title, kind, imageUrl, size = "md", tilt = 0, onPress }: PosterProps) {
  const w = WIDTHS[size];
  const h = w * 1.5;
  const label = `${title}, ${kind === "tv" ? "TV" : "Film"} poster`;
  const hasImage = Boolean(imageUrl);
  // The title is sized so its longest word fits the poster width.
  const longest = title.split(/\s+/).reduce((m, s) => Math.max(m, s.length), 0);
  const titleSize = Math.round(w * Math.min(0.2, 1.34 / Math.max(longest, 1)));
  const tagSize = Math.max(8, Math.round(w * 0.08));
  const rotate = size === "lg" && tilt ? [{ rotate: `${tilt}deg` }] : undefined;

  const face = (
    <View
      width={w}
      height={h}
      // The art is absolutely positioned inside; on the web a View is not a positioning box by default.
      position="relative"
      overflow="hidden"
      borderRadius={radius.sm}
      backgroundColor={PLACEHOLDER_PAPER}
      borderWidth={1}
      borderColor="rgba(23, 22, 21, 0.14)"
      padding={Math.round(w * 0.1)}
      justifyContent="space-between"
      transform={rotate}
    >
      {hasImage ? (
        <Image
          source={{ uri: imageUrl as string }}
          accessible={false}
          style={{ position: "absolute", top: 0, left: 0, width: w, height: h }}
          resizeMode="cover"
        />
      ) : (
        <Text
          color={PLACEHOLDER_INK}
          fontFamily={fontFamilies.display}
          fontWeight={fontWeight.bold}
          fontSize={titleSize}
          lineHeight={textLineHeight(Math.round(titleSize * 1.02))}
          letterSpacing={-0.02 * titleSize}
          textTransform="lowercase"
        >
          {title}
        </Text>
      )}
      <View
        alignSelf="flex-start"
        borderRadius={radius.xs}
        backgroundColor={hasImage ? "$posterProtect" : "transparent"}
        paddingHorizontal={hasImage ? 5 : 0}
        paddingVertical={hasImage ? 3 : 0}
      >
        <Text
          color={hasImage ? "#F2EEE6" : PLACEHOLDER_INK}
          fontFamily={fontFamilies.mono}
          fontSize={tagSize}
          lineHeight={textLineHeight(Math.round(tagSize * 1.3))}
          letterSpacing={tagSize * 0.08}
        >
          {kind === "tv" ? "TV" : "FILM"}
        </Text>
      </View>
    </View>
  );

  if (!onPress) {
    return (
      <View role="img" aria-label={label} flexShrink={0}>
        {face}
      </View>
    );
  }
  return (
    <TamaguiButton
      role="button"
      aria-label={label}
      onPress={onPress}
      flexShrink={0}
      padding={0}
      borderWidth={0}
      backgroundColor="transparent"
      cursor="pointer"
      {...focusRing}
    >
      {face}
    </TamaguiButton>
  );
}

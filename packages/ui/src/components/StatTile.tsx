import { Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontWeight, radius } from "../tokens";

export interface StatTileProps {
  /** Short number or word, e.g. "214", "38h". */
  value: string;
  label: string;
  /** surface (default) is quiet; accent / sticker for one highlighted tile per row. */
  tone?: "surface" | "accent" | "sticker";
}

const TONES = {
  surface: { bg: "$surface1", fg: "$text", muted: "$textMuted" },
  accent: { bg: "$accent", fg: "$onAccent", muted: "$onAccent" },
  sticker: { bg: "$sticker", fg: "$onSticker", muted: "$onSticker" },
} as const;

/** One big number over a small mono label. Longer values step down in size so they stay on one line. */
export function StatTile({ value, label, tone = "surface" }: StatTileProps) {
  const t = TONES[tone];
  const size = value.length > 3 ? 30 : 40;
  return (
    <View flex={1} minWidth={0} padding={16} borderRadius={radius.lg} backgroundColor={t.bg}>
      <Text
        color={t.fg}
        fontFamily={fontFamilies.fat}
        fontSize={size}
        lineHeight={textLineHeight(size)}
        numberOfLines={1}
      >
        {value}
      </Text>
      <Text
        color={t.muted}
        marginTop={8}
        fontFamily={fontFamilies.mono}
        fontSize={10}
        lineHeight={textLineHeight(14)}
        fontWeight={fontWeight.medium}
        letterSpacing={1}
        textTransform="uppercase"
      >
        {label}
      </Text>
    </View>
  );
}

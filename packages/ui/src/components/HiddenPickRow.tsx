import { Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";

export interface HiddenPickRowProps {
  title: string;
  year: number | null;
  /** "Not interested" or "Already seen". */
  markLabel: string;
  onUndo: () => void;
  busy?: boolean;
}

/** One title hidden from picks, with an Undo button. */
export function HiddenPickRow({ title, year, markLabel, onUndo, busy = false }: HiddenPickRowProps) {
  return (
    <XStack alignItems="center" justifyContent="space-between" gap={12} flexWrap="wrap">
      <YStack flex={1} flexBasis={160} gap={2}>
        <Text
          color="$text"
          fontFamily={fontFamilies.ui}
          fontWeight={fontWeight.semibold}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(20)}
        >
          {year != null ? `${title} (${year})` : title}
        </Text>
        <Body color="$textMuted" fontSize={fontSize.caption} lineHeight={textLineHeight(16)}>
          {markLabel}
        </Body>
      </YStack>
      <Button
        variant="secondary"
        label="Undo"
        accessibilityLabel={`Undo for ${title}`}
        disabled={busy}
        onPress={onUndo}
      />
    </XStack>
  );
}

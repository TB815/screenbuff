import { XStack, YStack } from "tamagui";
import { textLineHeight } from "../textLineHeight";
import { fontSize } from "../tokens";
import { Body } from "./Body";
import { Icon } from "./Icon";

export interface HeldNoteProps {
  /** What to tell the author, one line each (heldNotes in @screenbuff/db). Draws nothing when empty. */
  lines: readonly string[];
}

/** A quiet note under your own words while nobody else can see them. */
export function HeldNote({ lines }: HeldNoteProps) {
  if (lines.length === 0) return null;
  return (
    <XStack role="note" alignItems="flex-start" gap={8}>
      <XStack paddingTop={1}>
        <Icon name="eye-off" size={16} color="$textMuted" />
      </XStack>
      <YStack flex={1} minWidth={0} gap={4}>
        {lines.map((line) => (
          <Body
            key={line}
            color="$textSoft"
            fontSize={fontSize.bodySm}
            lineHeight={textLineHeight(18)}
          >
            {line}
          </Body>
        ))}
      </YStack>
    </XStack>
  );
}

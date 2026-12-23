import { XStack, YStack } from "tamagui";
import { textLineHeight } from "../textLineHeight";
import { fontSize } from "../tokens";
import { Body } from "./Body";
import { Icon } from "./Icon";

/** What to tell someone under their own words (heldNotes in @screenbuff/db returns it). */
export interface HeldNotes {
  /** One line each. Nothing is drawn when there are none. */
  lines: readonly string[];
  /** Whether others can't see the words: only then is the crossed-out eye drawn. */
  hidden: boolean;
}

export interface HeldNoteProps {
  notes: HeldNotes | undefined;
}

/** A quiet note under your own words, usually because nobody else can see them. */
export function HeldNote({ notes }: HeldNoteProps) {
  if (!notes || notes.lines.length === 0) return null;
  return (
    <XStack role="note" alignItems="flex-start" gap={8}>
      {notes.hidden ? (
        <XStack paddingTop={1}>
          <Icon name="eye-off" size={16} color="$textMuted" />
        </XStack>
      ) : null}
      <YStack flex={1} minWidth={0} gap={4}>
        {notes.lines.map((line) => (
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

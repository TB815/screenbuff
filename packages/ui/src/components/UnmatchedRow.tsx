import { XStack, YStack } from "tamagui";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";

export interface UnmatchedRowProps {
  /** The title as it appeared in the import file. */
  name: string;
  year: number | null;
  /** Opens a search to pick the right title by hand. */
  onFind: () => void;
  onSkip: () => void;
}

/** A title from an import that could not be matched on its own: find it by hand, or skip it. */
export function UnmatchedRow({ name, year, onFind, onSkip }: UnmatchedRowProps) {
  return (
    <XStack
      alignItems="center"
      gap={12}
      flexWrap="wrap"
      paddingVertical={8}
      borderBottomWidth={1}
      borderBottomColor="$border"
    >
      <YStack flex={1} minWidth={140}>
        <Body fontWeight={fontWeight.semibold}>{name}</Body>
        {year != null ? (
          <Body color="$textMuted" fontSize={fontSize.bodySm}>
            {String(year)}
          </Body>
        ) : null}
      </YStack>
      <XStack gap={8}>
        <Button label="Find it" accessibilityLabel={`Find ${name}`} onPress={onFind} />
        <Button label="Skip" variant="ghost" accessibilityLabel={`Skip ${name}`} onPress={onSkip} />
      </XStack>
    </XStack>
  );
}

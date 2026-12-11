import { type ReactNode, useState } from "react";
import { Button as TamaguiButton, Text, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon } from "./Icon";

export interface MutedCollapseProps {
  /** The muted word or phrase that matched, or null when nothing did (then the content just shows). */
  phrase: string | null;
  children: ReactNode;
}

/** Hides a review or comment that mentions a muted word, with a Show button (like a spoiler). */
export function MutedCollapse({ phrase, children }: MutedCollapseProps) {
  const [shown, setShown] = useState(false);
  if (phrase == null || shown) return <>{children}</>;
  return (
    <XStack
      alignItems="center"
      gap={10}
      minHeight={layout.tapMin}
      paddingLeft={14}
      paddingRight={4}
      borderWidth={1}
      borderStyle="dashed"
      borderColor="$borderStrong"
      borderRadius={radius.md}
      backgroundColor="$surface2"
    >
      <Icon name="eye-off" size={18} color="$textMuted" />
      <Text
        flex={1}
        color="$textMuted"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.bodySm}
        lineHeight={textLineHeight(18)}
      >
        Hidden: mentions a muted word
      </Text>
      <TamaguiButton
        role="button"
        aria-label="Show"
        onPress={() => setShown(true)}
        minHeight={layout.tapMin}
        height="auto"
        paddingHorizontal={12}
        borderWidth={0}
        borderRadius={radius.sm}
        backgroundColor="transparent"
        cursor="pointer"
        {...focusRing}
      >
        <Text
          color="$accent"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.semibold}
        >
          Show
        </Text>
      </TamaguiButton>
    </XStack>
  );
}

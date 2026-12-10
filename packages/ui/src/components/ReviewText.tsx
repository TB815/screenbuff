import { useState } from "react";
import { Button as TamaguiButton, Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon } from "./Icon";

export interface ReviewTextProps {
  text: string;
  /** Hides the text behind a labelled cover until it is pressed. */
  spoiler?: boolean;
  /**
   * Called when the cover is pressed, for text that is only fetched then. If it returns a promise
   * that fails, the cover goes back so it can be pressed again.
   */
  onReveal?: () => void | Promise<void>;
  /** Cuts long text short, for feeds. */
  numberOfLines?: number;
}

/** A review's words, in the serif face, behind a spoiler cover when needed. */
export function ReviewText({ text, spoiler = false, onReveal, numberOfLines }: ReviewTextProps) {
  const [shown, setShown] = useState(false);
  async function reveal() {
    setShown(true);
    try {
      await onReveal?.();
    } catch {
      setShown(false);
    }
  }
  if (spoiler && !shown) {
    return (
      <TamaguiButton
        role="button"
        aria-label="Contains spoilers. Tap to show."
        onPress={() => void reveal()}
        minHeight={72}
        paddingHorizontal={16}
        flexDirection="row"
        alignItems="center"
        gap={10}
        borderWidth={1}
        borderStyle="dashed"
        borderColor="$borderStrong"
        borderRadius={radius.md}
        backgroundColor="$surface2"
        cursor="pointer"
        {...focusRing}
      >
        <Icon name="eye-off" size={20} />
        <Text
          color="$text"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(20)}
          fontWeight={fontWeight.semibold}
        >
          Contains spoilers. Tap to show.
        </Text>
      </TamaguiButton>
    );
  }
  return (
    <Text
      color="$textSoft"
      fontFamily={fontFamilies.review}
      fontSize={fontSize.review}
      lineHeight={textLineHeight(Math.round(fontSize.review * 1.6))}
      {...(numberOfLines ? { numberOfLines } : {})}
    >
      {text}
    </Text>
  );
}

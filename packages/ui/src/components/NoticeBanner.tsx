import { Text, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, radius } from "../tokens";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

export interface NoticeBannerProps {
  message: string;
  /** Without it the banner has no close button. */
  onDismiss?: () => void;
}

/** A short note across the top of the home screen, e.g. "Your review of Heat was removed...". */
export function NoticeBanner({ message, onDismiss }: NoticeBannerProps) {
  return (
    <XStack
      role="status"
      alignItems="flex-start"
      gap={10}
      paddingVertical={12}
      paddingLeft={14}
      paddingRight={onDismiss ? 4 : 14}
      borderWidth={1}
      borderColor="$warning"
      borderRadius={radius.md}
      backgroundColor="$surface2"
    >
      <XStack paddingTop={2}>
        <Icon name="flag" size={18} color="$warning" />
      </XStack>
      <Text
        flex={1}
        color="$text"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.bodySm}
        lineHeight={textLineHeight(20)}
      >
        {message}
      </Text>
      {onDismiss ? <IconButton icon="x" label="Dismiss" onPress={onDismiss} /> : null}
    </XStack>
  );
}

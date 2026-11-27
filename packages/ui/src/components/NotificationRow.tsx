import { Button as TamaguiButton, Text, View, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";

export interface NotificationRowProps {
  text: string;
  /** e.g. "3m". */
  time: string;
  unread: boolean;
  onPress(): void;
}

/** One line of the notifications list. Unread rows get an accent dot and heavier text. */
export function NotificationRow({ text, time, unread, onPress }: NotificationRowProps) {
  return (
    <TamaguiButton
      role="button"
      aria-label={`${unread ? "Unread: " : ""}${text}, ${time}`}
      onPress={onPress}
      flexDirection="row"
      alignItems="center"
      justifyContent="flex-start"
      gap={12}
      width="100%"
      height="auto"
      minHeight={layout.tapMin}
      paddingVertical={12}
      paddingHorizontal={12}
      borderWidth={0}
      borderRadius={radius.md}
      backgroundColor={unread ? "$accentSoft" : "transparent"}
      cursor="pointer"
      {...focusRing}
    >
      <View
        aria-hidden
        width={8}
        height={8}
        flexShrink={0}
        borderRadius={radius.pill}
        backgroundColor={unread ? "$accent" : "transparent"}
      />
      <YStack flex={1} minWidth={0} gap={2}>
        <Text
          color="$text"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(20)}
          fontWeight={unread ? fontWeight.semibold : fontWeight.regular}
        >
          {text}
        </Text>
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.caption}
          lineHeight={textLineHeight(16)}
        >
          {time}
        </Text>
      </YStack>
    </TamaguiButton>
  );
}

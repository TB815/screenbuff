import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";

export interface NotificationRowProps {
  text: string;
  /** e.g. "3m". Text, since it's part of the spoken name. Blank until it's known. */
  time: string;
  unread: boolean;
  /** Where the row links to on the web: a real link. Without one the row is a button. */
  href?: string;
  /** What a press does on phones, which have no address bar. */
  onPress?: () => void;
}

/** One line of the notifications list. Unread rows get an accent dot and heavier text. */
export function NotificationRow({ text, time, unread, href, onPress }: NotificationRowProps) {
  const when = time ? `, ${time}` : "";
  const frame = {
    "aria-label": `${unread ? "Unread: " : ""}${text}${when}`,
    onPress,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 12,
    width: "100%",
    height: "auto",
    minHeight: layout.tapMin,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 0,
    borderRadius: radius.md,
    backgroundColor: unread ? "$accentSoft" : "transparent",
    cursor: "pointer",
    ...focusRing,
  } as const;
  const content = (
    <>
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
    </>
  );
  if (href) {
    return (
      // render="a" makes a real link on the web (not underlined); native ignores href and render.
      <XStack
        {...({ href, render: "a", style: { textDecorationLine: "none" } } as object)}
        role="link"
        {...frame}
      >
        {content}
      </XStack>
    );
  }
  return (
    <TamaguiButton role="button" {...frame}>
      {content}
    </TamaguiButton>
  );
}

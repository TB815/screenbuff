import type { ReactNode } from "react";
import { Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout } from "../tokens";
import { Avatar } from "./Avatar";
import { focusRing } from "./focus";

export interface UserRowProps {
  /** Without the @. */
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  /** Where the row links to (the person's profile). */
  href: string;
  /** Press handler for phones, which have no address bar. */
  onPress?: () => void;
  /** A FollowButton, Remove, or Approve and Decline. Sits beside the link, not inside it. */
  trailing?: ReactNode;
}

/** One person in a list (followers, following, requests, search): avatar, name, @username, and a trailing action. */
export function UserRow({
  username,
  displayName,
  avatarUrl,
  href,
  onPress,
  trailing,
}: UserRowProps) {
  const name = displayName || `@${username}`;
  return (
    <XStack alignItems="center" gap={12} minHeight={layout.tapMin} paddingVertical={8}>
      <XStack
        // render="a" makes a real link on the web; native ignores both props.
        {...({ href, render: "a" } as object)}
        role="link"
        aria-label={`${name}, @${username}`}
        onPress={onPress}
        flex={1}
        minWidth={0}
        minHeight={layout.tapMin}
        alignItems="center"
        gap={12}
        cursor="pointer"
        {...focusRing}
      >
        <Avatar name={displayName || username} url={avatarUrl} size={44} />
        <YStack flex={1} minWidth={0}>
          <Text
            color="$text"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.body}
            lineHeight={textLineHeight(20)}
            fontWeight={fontWeight.semibold}
            numberOfLines={1}
          >
            {name}
          </Text>
          {displayName ? (
            <Text
              color="$textMuted"
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.bodySm}
              lineHeight={textLineHeight(18)}
              numberOfLines={1}
            >
              {`@${username}`}
            </Text>
          ) : null}
        </YStack>
      </XStack>
      {trailing ? (
        <XStack flexShrink={0} alignItems="center" gap={8}>
          {trailing}
        </XStack>
      ) : null}
    </XStack>
  );
}

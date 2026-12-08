import type { ReactNode } from "react";
import { Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Avatar } from "./Avatar";
import { RatingDisplay } from "./RatingDisplay";
import { TextLink } from "./TextLink";

export interface FeedItemProps {
  verb: "logged" | "reviewed" | "ranked" | "listed";
  /** Display name of the friend. */
  user: string;
  avatarUrl?: string | null;
  /** The title (or list name) the activity is about. */
  title: string;
  rating?: number | null;
  /** e.g. "2h". */
  time: ReactNode;
  /** Small poster shown at the right. */
  poster?: ReactNode;
  /** Where the title links to. */
  href: string;
  onTitlePress?: () => void;
  /** Extra content under the line, such as a review excerpt or a Top 5 list. */
  children?: ReactNode;
}

const VERBS = {
  logged: "logged",
  reviewed: "reviewed",
  ranked: "ranked their Top 5 for",
  listed: "made a list:",
} as const;

const strong = { color: "$text", fontWeight: fontWeight.semibold } as const;

/** One row of friends' activity (design: components/social/FeedItem). */
export function FeedItem({
  verb,
  user,
  avatarUrl,
  title,
  rating,
  time,
  poster,
  href,
  onTitlePress,
  children,
}: FeedItemProps) {
  return (
    <XStack
      role="article"
      gap={12}
      paddingVertical={14}
      borderBottomWidth={1}
      borderBottomColor="$border"
    >
      <Avatar name={user} url={avatarUrl} size={40} />
      <YStack flex={1} minWidth={0} gap={8}>
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(21)}
        >
          <Text {...strong}>{user}</Text>
          {` ${VERBS[verb]} `}
          <TextLink href={href} onPress={onTitlePress} {...strong}>
            {title}
          </TextLink>
          <Text fontSize={fontSize.caption} color="$textMuted">
            {"  "}
            {time}
          </Text>
        </Text>
        {rating != null ? <RatingDisplay value={rating} size={14} /> : null}
        {children}
      </YStack>
      {poster ? <View flexShrink={0}>{poster}</View> : null}
    </XStack>
  );
}

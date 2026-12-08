import { Pressable } from "react-native";
import { Text, View, YStack } from "tamagui";
import { starCount } from "../ratingText";
import { layout } from "../tokens";
import { Avatar } from "./Avatar";
import { FEED_VERBS, FeedHeadline, feedStrong } from "./FeedHeadline";
import type { FeedItemProps } from "./FeedItem";
import { RatingDisplay } from "./RatingDisplay";

const AVATAR = 40;
const GAP = 12;

/**
 * FeedItem on phones: everything but the children is one link, since a word in a line of text is
 * too small to tap. The children (a review, with its spoiler button) go underneath, outside it.
 */
export function FeedItemNative({
  verb,
  user,
  avatarUrl,
  title,
  rating,
  time,
  poster,
  onTitlePress,
  children,
}: FeedItemProps) {
  const label = [
    `${user} ${FEED_VERBS[verb]} ${title}`,
    rating != null ? `rated ${starCount(rating)} out of 5` : null,
    typeof time === "string" ? time : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <YStack
      role="article"
      gap={8}
      paddingVertical={14}
      borderBottomWidth={1}
      borderBottomColor="$border"
    >
      <Pressable
        role="link"
        aria-label={label}
        onPress={onTitlePress}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "flex-start",
          gap: GAP,
          minHeight: layout.tapMin,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Avatar name={user} url={avatarUrl} size={AVATAR} />
        <YStack flex={1} minWidth={0} gap={8}>
          <FeedHeadline
            verb={verb}
            user={user}
            title={<Text {...feedStrong}>{title}</Text>}
            time={time}
          />
          {rating != null ? <RatingDisplay value={rating} size={14} /> : null}
        </YStack>
        {poster ? <View flexShrink={0}>{poster}</View> : null}
      </Pressable>
      {children ? (
        <YStack gap={8} paddingLeft={AVATAR + GAP}>
          {children}
        </YStack>
      ) : null}
    </YStack>
  );
}

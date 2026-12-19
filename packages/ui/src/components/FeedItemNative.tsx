import { Pressable } from "react-native";
import { Text, View, XStack, YStack } from "tamagui";
import { starCount } from "../ratingText";
import { layout } from "../tokens";
import { Avatar } from "./Avatar";
import { FEED_VERBS, FeedDetails, FeedHeadline, feedStrong } from "./FeedHeadline";
import type { FeedItemProps } from "./FeedItem";

const AVATAR = 40;
// The avatar and the gap after it. The avatar's target is 44 wide, so it takes some of the gap.
const INDENT = 52;

/**
 * FeedItem on phones: the avatar opens the friend's profile, and everything beside it is one link,
 * since a word in a line of text is too small to tap. The children (a review, with its spoiler
 * button) go underneath, outside both.
 */
export function FeedItemNative({
  verb,
  user,
  avatarUrl,
  supporter = false,
  title,
  rating,
  time,
  poster,
  onUserPress,
  onTitlePress,
  children,
}: FeedItemProps) {
  const label = [
    `${user} ${FEED_VERBS[verb]} ${title}`,
    rating != null ? `rated ${starCount(rating)} out of 5` : null,
    typeof time === "string" ? time : null,
    supporter ? `${user} is a supporter` : null,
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
      <XStack alignItems="flex-start">
        <View width={INDENT}>
          {onUserPress ? (
            <Pressable
              role="link"
              aria-label={`${user}'s profile`}
              onPress={onUserPress}
              style={({ pressed }) => ({
                width: layout.tapMin,
                minHeight: layout.tapMin,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <Avatar name={user} url={avatarUrl} size={AVATAR} />
            </Pressable>
          ) : (
            <Avatar name={user} url={avatarUrl} size={AVATAR} />
          )}
        </View>
        <Pressable
          role="link"
          aria-label={label}
          onPress={onTitlePress}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 12,
            minHeight: layout.tapMin,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <YStack flex={1} minWidth={0} gap={8}>
            <FeedHeadline
              verb={verb}
              user={<Text {...feedStrong}>{user}</Text>}
              title={<Text {...feedStrong}>{title}</Text>}
              time={time}
            />
            <FeedDetails supporter={supporter} rating={rating} />
          </YStack>
          {poster ? <View flexShrink={0}>{poster}</View> : null}
        </Pressable>
      </XStack>
      {children ? (
        <YStack gap={8} paddingLeft={INDENT}>
          {children}
        </YStack>
      ) : null}
    </YStack>
  );
}

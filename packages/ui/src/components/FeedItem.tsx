import type { ReactNode } from "react";
import { Platform } from "react-native";
import { Text, View, XStack, YStack } from "tamagui";
import { Avatar } from "./Avatar";
import { type FEED_VERBS, FeedDetails, FeedHeadline, feedStrong } from "./FeedHeadline";
import { FeedItemNative } from "./FeedItemNative";
import { TextLink } from "./TextLink";

export interface FeedItemProps {
  verb: keyof typeof FEED_VERBS;
  /** Display name of the friend. */
  user: string;
  avatarUrl?: string | null;
  /** Shows the friend's Supporter badge. */
  supporter?: boolean;
  /** Where the friend's name links to on the web (their profile). */
  userHref?: string;
  /** What pressing the friend's avatar does on phones. */
  onUserPress?: () => void;
  /** The title (or list name) the activity is about. */
  title: string;
  rating?: number | null;
  /** e.g. "2h". */
  time: ReactNode;
  /** Small poster shown at the right. */
  poster?: ReactNode;
  /** Where the title links to on the web. */
  href: string;
  /** What a press does on phones, which have no address bar. */
  onTitlePress?: () => void;
  /** Extra content under the line, such as a review excerpt or a Top 5 list. */
  children?: ReactNode;
}

/** One row of friends' activity (design: components/social/FeedItem). */
export function FeedItem(props: FeedItemProps) {
  if (Platform.OS !== "web") return <FeedItemNative {...props} />;
  const {
    verb,
    user,
    avatarUrl,
    supporter = false,
    userHref,
    title,
    rating,
    time,
    poster,
    href,
    onTitlePress,
    children,
  } = props;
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
        <FeedHeadline
          verb={verb}
          user={
            userHref ? (
              <TextLink href={userHref} {...feedStrong}>
                {user}
              </TextLink>
            ) : (
              <Text {...feedStrong}>{user}</Text>
            )
          }
          title={
            <TextLink href={href} onPress={onTitlePress} {...feedStrong}>
              {title}
            </TextLink>
          }
          time={time}
        />
        <FeedDetails supporter={supporter} rating={rating} />
        {children}
      </YStack>
      {poster ? <View flexShrink={0}>{poster}</View> : null}
    </XStack>
  );
}

import { useState } from "react";
import { Image } from "react-native";
import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { Badge } from "./Badge";
import { focusRing } from "./focus";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { RatingDisplay } from "./RatingDisplay";

export interface ReviewCardProps {
  /** The reviewer's display name. */
  author: string;
  avatarUrl?: string | null;
  /** e.g. "Watched Mar 2". */
  date: string;
  rating: number | null;
  text: string;
  /** Hides the text behind a labelled cover until it is pressed. */
  spoiler?: boolean;
  /** Shows the dashed "Imported" badge. */
  imported?: boolean;
  likes: number;
  liked?: boolean;
  /** False on your own review: no like button, just the count (when there are likes). */
  canLike?: boolean;
  onLike?: () => void;
  /** Shows a flag button that opens the report flow. */
  onReport?: () => void;
  /** Short lowercase tilted label on the top-right corner, e.g. "fan favorite". */
  sticker?: string;
}

const AVATAR = 36;

function Avatar({ name, url }: { name: string; url?: string | null }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <View
      aria-hidden
      width={AVATAR}
      height={AVATAR}
      flexShrink={0}
      borderRadius={radius.pill}
      overflow="hidden"
      backgroundColor="$surface3"
      alignItems="center"
      justifyContent="center"
    >
      {url ? (
        <Image
          source={{ uri: url }}
          accessible={false}
          style={{ width: AVATAR, height: AVATAR }}
          resizeMode="cover"
        />
      ) : (
        <Text
          color="$text"
          fontFamily={fontFamilies.display}
          fontWeight={fontWeight.bold}
          fontSize={Math.round(AVATAR * 0.38)}
          lineHeight={textLineHeight(16)}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

/** A review in a feed or on a title page: author, rating, serif review text, like and report. */
export function ReviewCard({
  author,
  avatarUrl,
  date,
  rating,
  text,
  spoiler = false,
  imported = false,
  likes,
  liked = false,
  canLike = true,
  onLike,
  onReport,
  sticker,
}: ReviewCardProps) {
  const [shown, setShown] = useState(false);
  const covered = spoiler && !shown;
  return (
    <YStack
      role="article"
      gap={12}
      padding={16}
      borderRadius={radius.lg}
      backgroundColor="$surface1"
    >
      <XStack alignItems="center" gap={10}>
        <Avatar name={author} url={avatarUrl} />
        <YStack flex={1} minWidth={0}>
          <Text
            color="$text"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.body}
            lineHeight={textLineHeight(20)}
            fontWeight={fontWeight.semibold}
          >
            {author}
          </Text>
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.caption}
            lineHeight={textLineHeight(16)}
          >
            {date}
          </Text>
        </YStack>
        {imported ? <Badge kind="imported" /> : null}
      </XStack>
      {rating != null ? <RatingDisplay value={rating} showValue /> : null}
      {covered ? (
        <TamaguiButton
          role="button"
          aria-label="Contains spoilers. Tap to show."
          onPress={() => setShown(true)}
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
      ) : (
        <Text
          color="$textSoft"
          fontFamily={fontFamilies.review}
          fontSize={fontSize.review}
          lineHeight={textLineHeight(Math.round(fontSize.review * 1.6))}
        >
          {text}
        </Text>
      )}
      <XStack alignItems="center" gap={4} marginLeft={-10}>
        {canLike ? (
          <IconButton icon="heart" label="Like" count={likes} active={liked} onPress={onLike} />
        ) : likes > 0 ? (
          <XStack alignItems="center" gap={6} minHeight={44} paddingHorizontal={10}>
            <Icon name="heart" size={20} color="$textMuted" />
            <Text
              color="$textMuted"
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.bodySm}
              lineHeight={textLineHeight(18)}
              fontWeight={fontWeight.semibold}
            >
              {likes === 1 ? "1 like" : `${likes} likes`}
            </Text>
          </XStack>
        ) : null}
        <View flex={1} />
        {onReport ? <IconButton icon="flag" label="Report" onPress={onReport} /> : null}
      </XStack>
      {sticker ? (
        <View
          position="absolute"
          top={-10}
          right={14}
          paddingVertical={5}
          paddingHorizontal={9}
          borderRadius={radius.pill}
          backgroundColor="$sticker"
          transform={[{ rotate: "4deg" }]}
        >
          <Text
            color="$onSticker"
            fontFamily={fontFamilies.ui}
            fontSize={11}
            lineHeight={textLineHeight(14)}
            fontWeight={fontWeight.bold}
          >
            {sticker}
          </Text>
        </View>
      ) : null}
    </YStack>
  );
}

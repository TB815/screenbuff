import { Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { Avatar } from "./Avatar";
import { Badge } from "./Badge";
import { HeldNote, type HeldNotes } from "./HeldNote";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { MutedCollapse } from "./MutedCollapse";
import { RatingDisplay } from "./RatingDisplay";
import { ReviewText } from "./ReviewText";
import { TextLink } from "./TextLink";

export interface ReviewCardProps {
  /** The reviewer's display name. */
  author: string;
  avatarUrl?: string | null;
  /** Shows the Supporter badge beside the reviewer's name. */
  supporter?: boolean;
  /** e.g. "Watched Mar 2". */
  date: string;
  rating: number | null;
  text: string;
  /** Hides the text behind a labelled cover until it is pressed. */
  spoiler?: boolean;
  /** Called when the spoiler cover is pressed (see ReviewText). */
  onReveal?: () => void | Promise<void>;
  /** Shows the dashed "Imported" badge. */
  imported?: boolean;
  likes: number;
  liked?: boolean;
  /** False on your own review: no like button, just the count (when there are likes). */
  canLike?: boolean;
  onLike?: () => void;
  /** Shows a flag button that opens the report flow. */
  onReport?: () => void;
  /** The review's own page. Adds a "Comments" link to it. */
  href?: string;
  /** What that link does on phones, which have no address bar. */
  onOpen?: () => void;
  /** The muted word that matched this review, if any: the text is hidden behind "Show". */
  mutedPhrase?: string | null;
  /** For your own review while others can't see it (heldNotes in @screenbuff/db). */
  notes?: HeldNotes;
  /** Short lowercase tilted label on the top-right corner, e.g. "fan favorite". */
  sticker?: string;
}

/** A review in a feed or on a title page: author, rating, serif review text, like and report. */
export function ReviewCard({
  author,
  avatarUrl,
  supporter = false,
  date,
  rating,
  text,
  spoiler = false,
  onReveal,
  imported = false,
  likes,
  liked = false,
  canLike = true,
  onLike,
  onReport,
  href,
  onOpen,
  sticker,
  mutedPhrase = null,
  notes,
}: ReviewCardProps) {
  return (
    <YStack
      role="article"
      gap={12}
      padding={16}
      borderRadius={radius.lg}
      backgroundColor="$surface1"
    >
      <XStack alignItems="center" gap={10}>
        <Avatar name={author} url={avatarUrl} size={36} />
        <YStack flex={1} minWidth={0}>
          <XStack alignItems="center" flexWrap="wrap" columnGap={8} rowGap={4}>
            <Text
              color="$text"
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.body}
              lineHeight={textLineHeight(20)}
              fontWeight={fontWeight.semibold}
            >
              {author}
            </Text>
            {supporter ? <Badge kind="supporter" /> : null}
          </XStack>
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
      <MutedCollapse phrase={mutedPhrase}>
        <ReviewText text={text} spoiler={spoiler} onReveal={onReveal} />
      </MutedCollapse>
      <HeldNote notes={notes} />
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
        {href ? (
          <TextLink
            href={href}
            onPress={onOpen}
            aria-label={`Comments on ${author}'s review`}
            color="$textMuted"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.bodySm}
            lineHeight={textLineHeight(44)}
            fontWeight={fontWeight.semibold}
            paddingHorizontal={10}
          >
            Comments
          </TextLink>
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

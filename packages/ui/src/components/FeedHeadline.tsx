import type { ReactNode } from "react";
import { Text, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Badge } from "./Badge";
import { RatingDisplay } from "./RatingDisplay";

export const FEED_VERBS = {
  logged: "logged",
  reviewed: "reviewed",
  ranked: "ranked their Top 5 for",
  listed: "made a list:",
} as const;

export const feedStrong = { color: "$text", fontWeight: fontWeight.semibold } as const;

/** "Dana reviewed Harbor Lights  2h", the first line of a FeedItem. */
export function FeedHeadline({
  verb,
  user,
  title,
  time,
}: {
  verb: keyof typeof FEED_VERBS;
  user: ReactNode;
  title: ReactNode;
  time: ReactNode;
}) {
  return (
    <Text
      color="$textMuted"
      fontFamily={fontFamilies.ui}
      fontSize={fontSize.body}
      lineHeight={textLineHeight(21)}
    >
      {user}
      {` ${FEED_VERBS[verb]} `}
      {title}
      <Text fontSize={fontSize.caption} color="$textMuted">
        {"  "}
        {time}
      </Text>
    </Text>
  );
}

/** The line under the headline: the person's Supporter badge and their rating, when there are any. */
export function FeedDetails({
  supporter,
  rating,
}: {
  supporter: boolean;
  rating: number | null | undefined;
}) {
  if (!supporter && rating == null) return null;
  return (
    <XStack alignItems="center" flexWrap="wrap" gap={8}>
      {supporter ? <Badge kind="supporter" /> : null}
      {rating != null ? <RatingDisplay value={rating} size={14} /> : null}
    </XStack>
  );
}

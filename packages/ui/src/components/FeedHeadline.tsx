import type { ReactNode } from "react";
import { Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";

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
  user: string;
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
      <Text {...feedStrong}>{user}</Text>
      {` ${FEED_VERBS[verb]} `}
      {title}
      <Text fontSize={fontSize.caption} color="$textMuted">
        {"  "}
        {time}
      </Text>
    </Text>
  );
}

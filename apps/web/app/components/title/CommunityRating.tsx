"use client";

import { formatRating, type RatingSummary } from "@screenbuff/db";
import { Body, fontFamilies, RatingDisplay, RatingHistogram, textLineHeight } from "@screenbuff/ui";
import { Text, XStack, YStack } from "tamagui";
import { ratingCountLabel } from "../../../lib/format";

/** The community rating card: the average, how many rated, and the spread of ratings. */
export function CommunityRating({ rating }: { rating: RatingSummary | null }) {
  const average = rating ? Number(rating.average) : null;
  return (
    <YStack
      role="group"
      aria-label="Community rating"
      width={240}
      maxWidth="100%"
      gap={12}
      padding={16}
      borderRadius={14}
      backgroundColor="$surface1"
    >
      <Body
        color="$textMuted"
        fontFamily={fontFamilies.mono}
        fontSize={10}
        letterSpacing={1}
        textTransform="uppercase"
      >
        Community rating
      </Body>
      <XStack alignItems="center" gap={10}>
        {average !== null ? (
          <Text
            aria-hidden
            color="$text"
            fontFamily={fontFamilies.fat}
            fontSize={40}
            lineHeight={textLineHeight(40)}
            transform={[{ rotate: "-4deg" }]}
          >
            {formatRating(average)}
          </Text>
        ) : null}
        <YStack gap={2}>
          <RatingDisplay value={average} size={14} />
          <Body color="$textMuted" fontSize={12}>
            {ratingCountLabel(rating?.total ?? 0)}
          </Body>
        </YStack>
      </XStack>
      {rating ? <RatingHistogram counts={rating.histogram} /> : null}
    </YStack>
  );
}

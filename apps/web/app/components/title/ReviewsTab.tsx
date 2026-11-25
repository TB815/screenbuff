"use client";

import { getTitleReviews, REVIEWS_PAGE_SIZE, type TitleReview } from "@screenbuff/db";
import { Body, Button, EmptyState, ReviewCard } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { watchedLabel } from "../../../lib/format";
import { createClient } from "../../../lib/supabase/browser";
import { Grid } from "../Content";

/** Reviews for a title, most liked first, 20 at a time. */
export function ReviewsTab({ titleId, initial }: { titleId: number; initial: TitleReview[] }) {
  const [reviews, setReviews] = useState(initial);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initial.length === REVIEWS_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function showMore() {
    setLoading(true);
    setFailed(false);
    try {
      const next = await getTitleReviews(createClient(), titleId, page + 1);
      // A review can move between pages while we read them (new likes), so skip repeats.
      setReviews((current) => {
        const seen = new Set(current.map((r) => r.log_id));
        return [...current, ...next.filter((r) => !seen.has(r.log_id))];
      });
      setPage(page + 1);
      setHasMore(next.length === REVIEWS_PAGE_SIZE);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (reviews.length === 0) {
    return <EmptyState title="No reviews yet">Be the first to say what you thought.</EmptyState>;
  }
  return (
    <YStack gap={24}>
      <Grid>
        {reviews.map((r) => (
          <ReviewCard
            key={r.log_id}
            author={r.display_name || `@${r.username}`}
            avatarUrl={r.avatar_url}
            date={watchedLabel(r.watched_on)}
            rating={r.rating}
            text={r.review}
            spoiler={r.contains_spoilers}
            imported={r.source === "import"}
            likes={r.like_count}
            liked={r.liked_by_me}
          />
        ))}
      </Grid>
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load more reviews. Try again.
        </Body>
      ) : null}
      {hasMore ? (
        <YStack alignSelf="flex-start">
          <Button
            label="Show more"
            variant="secondary"
            loading={loading}
            onPress={() => void showMore()}
          />
        </YStack>
      ) : null}
    </YStack>
  );
}

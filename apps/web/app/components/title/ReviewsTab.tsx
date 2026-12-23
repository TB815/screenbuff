"use client";

import { track } from "@screenbuff/analytics";
import {
  clearAutoSpoiler,
  getTitleReviews,
  heldNotes,
  isHeld,
  likeReview,
  mutedMatch,
  type myMarkedReviews,
  REVIEWS_PAGE_SIZE,
  unlikeReview,
  type TitleReview,
  watchedLabel,
  withLike,
  withMyReviews,
} from "@screenbuff/db";
import { Body, Button, EmptyState, ReviewCard } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Grid } from "../Content";
import { ReportFlow, useMutedWords, type ReportSubject } from "../safety";

/**
 * Reviews for a title, most liked first, 20 at a time. You can like other people's reviews
 * (signed out, the heart goes to sign-in); your own have no like button. A review of yours that is
 * still being checked comes first: only you can see it.
 */
export function ReviewsTab({
  titleId,
  initial,
  mine,
  viewerId,
}: {
  titleId: number;
  initial: TitleReview[];
  mine: ReturnType<typeof myMarkedReviews>;
  /** The signed-in person, or null. */
  viewerId: string | null;
}) {
  const router = useRouter();
  const [reviews, setReviews] = useState(initial);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initial.length === REVIEWS_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [likeFailed, setLikeFailed] = useState(false);
  const mutedWords = useMutedWords(!!viewerId);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);

  // A fresh first page from the server (after you log or edit something) starts the list over.
  useEffect(() => {
    setReviews(initial);
    setPage(0);
    setHasMore(initial.length === REVIEWS_PAGE_SIZE);
  }, [initial]);

  async function toggleLike(review: TitleReview) {
    if (!viewerId) {
      router.push("/sign-in");
      return;
    }
    const like = !review.liked_by_me;
    const update = (liked: boolean) =>
      setReviews((current) => withLike(current, review.log_id, liked));
    update(like);
    setLikeFailed(false);
    try {
      const client = createClient();
      if (like) await likeReview(client, review.log_id);
      else await unlikeReview(client, review.log_id);
      if (like) track("review_liked");
    } catch {
      update(!like);
      setLikeFailed(true);
    }
  }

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

  const shown = withMyReviews(reviews, mine);
  if (shown.length === 0) {
    return <EmptyState title="No reviews yet">Be the first to say what you thought.</EmptyState>;
  }
  return (
    <YStack gap={24}>
      <Grid>
        {shown.map((r) => (
          <ReviewCard
            key={r.log_id}
            author={r.display_name || `@${r.username}`}
            avatarUrl={r.avatar_url}
            supporter={r.supporter}
            date={watchedLabel(r.watched_on)}
            rating={r.rating}
            text={r.review}
            spoiler={r.contains_spoilers}
            onNotSpoiler={
              r.auto_blurred
                ? async () => {
                    await clearAutoSpoiler(createClient(), r.log_id);
                    router.refresh();
                  }
                : undefined
            }
            imported={r.source === "import"}
            // Nobody can comment on it until it's checked.
            href={isHeld(r.held) ? undefined : `/review/${r.log_id}`}
            likes={r.like_count}
            liked={r.liked_by_me}
            canLike={r.user_id !== viewerId}
            onLike={() => void toggleLike(r)}
            mutedPhrase={mutedMatch(r.review, mutedWords)}
            notes={heldNotes(r.held)}
            onReport={
              viewerId && r.user_id !== viewerId
                ? () =>
                    setReporting({
                      target: { kind: "review", id: r.log_id },
                      authorName: r.display_name || `@${r.username}`,
                      authorUsername: r.username,
                    })
                : undefined
            }
          />
        ))}
      </Grid>
      {reporting ? <ReportFlow subject={reporting} onClose={() => setReporting(null)} /> : null}
      {likeFailed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t save that like. Try again.
        </Body>
      ) : null}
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

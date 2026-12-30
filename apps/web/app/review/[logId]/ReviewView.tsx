"use client";

import { track } from "@screenbuff/analytics";
import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  clearAutoSpoiler,
  heldNotes,
  isHeld,
  likeReview,
  mutedMatch,
  seasonName,
  unlikeReview,
  watchedLabel,
  type CommentRow,
  type ReviewDetail,
} from "@screenbuff/db";
import { Body, Heading, Poster, ReviewCard } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Comments } from "../../components/Comments";
import { ShareButton } from "../../components/ShareButton";
import { Content } from "../../components/Content";
import { BlockLink, TextLink } from "../../components/TextLink";
import { ReportFlow, useMutedWords } from "../../components/safety";
import { useReviewText } from "../../components/useReviewText";

/** One review: the title it's of, the review with its likes, then comments. */
export function ReviewView({
  review,
  comments,
  viewerId,
}: {
  review: ReviewDetail;
  comments: CommentRow[];
  /** The signed-in person, or null. */
  viewerId: string | null;
}) {
  const router = useRouter();
  const { title, author } = review;
  const authorName = author.display_name || `@${author.username}`;
  const { text, onReveal, failed } = useReviewText(review.logId, review.review);
  const [liked, setLiked] = useState(review.likedByMe);
  const [likes, setLikes] = useState(review.likeCount);
  const [saving, setSaving] = useState(false);
  const [likeFailed, setLikeFailed] = useState(false);
  const mutedWords = useMutedWords(!!viewerId);
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    setLiked(review.likedByMe);
    setLikes(review.likeCount);
  }, [review.likedByMe, review.likeCount]);

  async function toggleLike() {
    if (!viewerId) {
      router.push("/sign-in");
      return;
    }
    if (saving) return;
    const like = !liked;
    const show = (on: boolean) => {
      setLiked(on);
      setLikes((n) => n + (on ? 1 : -1));
    };
    show(like);
    setSaving(true);
    setLikeFailed(false);
    try {
      const client = createClient();
      if (like) await likeReview(client, review.logId);
      else await unlikeReview(client, review.logId);
      if (like) track("review_liked");
    } catch {
      show(!like);
      setLikeFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const titleHref = titlePath({
    media_type: title.media_type as "movie" | "tv",
    tmdb_id: title.tmdb_id,
    name: title.name,
  });

  return (
    <Content>
      <YStack gap={32} maxWidth={760}>
        <XStack gap={20} alignItems="center">
          <BlockLink href={titleHref} label={title.name}>
            <Poster
              title={title.name}
              kind={title.media_type === "tv" ? "tv" : "film"}
              imageUrl={imageUrl(title.poster_path, "w185")}
              size="sm"
            />
          </BlockLink>
          <YStack flex={1} minWidth={0} gap={6}>
            <Heading render="h1" fontSize={32}>
              {`Review of ${title.name}`}
            </Heading>
            {review.season ? <Body color="$textMuted">{seasonName(review.season)}</Body> : null}
            <TextLink href={`/u/${encodeURIComponent(author.username ?? "")}`}>
              {`@${author.username}`}
            </TextLink>
          </YStack>
        </XStack>
        <ReviewCard
          author={authorName}
          avatarUrl={author.avatar_url}
          supporter={author.supporter}
          date={watchedLabel(review.watchedOn)}
          rating={review.rating}
          text={text}
          spoiler={review.containsSpoilers}
          onNotSpoiler={
            review.autoBlurred && author.id === viewerId
              ? async () => {
                  await clearAutoSpoiler(createClient(), review.logId);
                  router.refresh();
                }
              : undefined
          }
          onReveal={onReveal}
          imported={review.source === "import"}
          likes={likes}
          liked={liked}
          canLike={author.id !== viewerId}
          onLike={() => void toggleLike()}
          mutedPhrase={mutedMatch(text, mutedWords)}
          notes={heldNotes(review.held)}
          onReport={viewerId && author.id !== viewerId ? () => setReporting(true) : undefined}
        />
        <XStack>
          <ShareButton
            card={{ kind: "review", logId: review.logId }}
            path={`/review/${review.logId}`}
          />
        </XStack>
        {reporting ? (
          <ReportFlow
            subject={{
              target: { kind: "review", id: review.logId },
              authorName: authorName,
              authorUsername: author.username,
            }}
            onClose={() => setReporting(false)}
          />
        ) : null}
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load this review. Try again.
          </Body>
        ) : null}
        {likeFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t save that like. Try again.
          </Body>
        ) : null}
        <Comments
          target={{ logId: review.logId }}
          comments={comments}
          signedIn={!!viewerId}
          canPost={!isHeld(review.held)}
          viewerId={viewerId}
          ownerName={authorName}
        />
      </YStack>
    </Content>
  );
}

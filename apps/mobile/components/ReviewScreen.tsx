import { track } from "@screenbuff/analytics";
import { imageUrl } from "@screenbuff/catalog";
import {
  clearAutoSpoiler,
  getComments,
  getReview,
  heldNotes,
  isHeld,
  likeReview,
  mutedMatch,
  parseReviewParam,
  seasonName,
  unlikeReview,
  watchedLabel,
  withoutSpoilers,
  type CommentRow,
  type Loaded,
  type ReviewDetail,
} from "@screenbuff/db";
import { Body, Heading, Poster, ReviewCard, TextLink, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { XStack, YStack } from "tamagui";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { titleLink } from "../lib/titleLink";
import { useLoaded } from "../lib/useLoaded";
import { useReviewText } from "../lib/useReviewText";
import { Comments } from "./Comments";
import { ErrorText } from "./ErrorText";
import { Loading, NotFound, Unavailable } from "./LoadStates";
import { ReportFlow, useMutedWords } from "./safety";
import { Scroller } from "./Scroller";
import { ShareButton } from "./ShareButton";
import { TopBar } from "./TopBar";

type ReviewData = {
  review: ReviewDetail;
  comments: CommentRow[];
  /** The signed-in person, or null. */
  viewerId: string | null;
};

async function loadReview(
  param: string | string[] | undefined,
  viewerId: string | null,
): Promise<Loaded<ReviewData>> {
  const logId = typeof param === "string" ? parseReviewParam(param) : null;
  if (logId === null) return { status: "not_found" };
  const client = supabase();
  const review = await getReview(client, logId);
  if (!review) return { status: "not_found" };
  const comments = await getComments(client, { logId });
  // Your own words come along even under a spoiler cover, so showing them never needs a connection.
  const mine = review.author.id === viewerId;
  return {
    status: "ok",
    data: { review: mine ? review : withoutSpoilers(review), comments, viewerId },
  };
}

/** One review: the title it's of, the review with its likes, then comments. */
export function ReviewScreen({ param }: { param: string | string[] | undefined }) {
  const { state } = useAuth();
  const viewerId = state.status === "ready" ? state.userId : null;
  const { loaded, reload, retry } = useLoaded(
    useCallback(() => loadReview(param, viewerId), [param, viewerId]),
  );
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? (
        <ReviewBody data={loaded.data} onChanged={() => void reload()} />
      ) : null}
    </Scroller>
  );
}

/** The review's likes, shown straight away and put back if saving fails. */
function useLike(review: ReviewDetail, signedIn: boolean, onChanged: () => void) {
  const router = useRouter();
  const [liked, setLiked] = useState(review.likedByMe);
  const [likes, setLikes] = useState(review.likeCount);
  const [failed, setFailed] = useState(false);

  // Each load brings the real numbers. One that lands mid-save may be from before it, so it is
  // left for the reload afterwards.
  const saving = useRef(false);
  useEffect(() => {
    if (saving.current) return;
    setLiked(review.likedByMe);
    setLikes(review.likeCount);
  }, [review]);

  async function toggle() {
    if (!signedIn) return router.push("/sign-in");
    if (saving.current) return;
    const like = !liked;
    const show = (on: boolean) => {
      setLiked(on);
      setLikes((n) => n + (on ? 1 : -1));
    };
    show(like);
    saving.current = true;
    setFailed(false);
    try {
      if (like) await likeReview(supabase(), review.logId);
      else await unlikeReview(supabase(), review.logId);
      if (like) track("review_liked");
    } catch {
      show(!like);
      setFailed(true);
    } finally {
      saving.current = false;
      onChanged();
    }
  }

  return {
    liked,
    likes,
    toggle: () => void toggle(),
    error: failed ? "We couldn't save that like. Try again." : null,
  };
}

function ReviewBody({
  data: { review, comments, viewerId },
  onChanged,
}: {
  data: ReviewData;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { title, author } = review;
  const { text, onReveal, error } = useReviewText(review.logId, review.review);
  const like = useLike(review, viewerId !== null, onChanged);
  const profile = `/u/${author.username}`;
  const authorName = author.display_name || `@${author.username}`;
  const mutedWords = useMutedWords(viewerId !== null);
  const [reporting, setReporting] = useState(false);

  return (
    <YStack gap={24}>
      <XStack gap={16} alignItems="center">
        <Poster
          title={title.name}
          kind={title.media_type === "tv" ? "tv" : "film"}
          imageUrl={imageUrl(title.poster_path, "w185")}
          size="sm"
          onPress={() => router.push(titleLink(title))}
        />
        <YStack flex={1} minWidth={0} gap={6}>
          <Heading fontSize={24} lineHeight={textLineHeight(28)}>
            {`Review of ${title.name}`}
          </Heading>
          {review.season ? <Body color="$textMuted">{seasonName(review.season)}</Body> : null}
          <Body>
            <TextLink href={profile} onPress={() => router.push(profile)} color="$accent">
              {`@${author.username}`}
            </TextLink>
          </Body>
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
                await clearAutoSpoiler(supabase(), review.logId);
                onChanged();
              }
            : undefined
        }
        onReveal={onReveal}
        imported={review.source === "import"}
        likes={like.likes}
        liked={like.liked}
        canLike={author.id !== viewerId}
        onLike={like.toggle}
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
            authorName,
            authorUsername: author.username,
          }}
          onClose={() => setReporting(false)}
          onChanged={onChanged}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      <ErrorText>{like.error}</ErrorText>
      <Comments
        target={{ logId: review.logId }}
        comments={comments}
        signedIn={viewerId !== null}
        canPost={!isHeld(review.held)}
        viewerId={viewerId}
        ownerName={authorName}
        onChanged={onChanged}
      />
    </YStack>
  );
}

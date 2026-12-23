import { getComments, getReview, isHeld, parseReviewParam, withoutSpoilers } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { loadViewer } from "../../../lib/loaders";
import { ownerIsPrivate } from "../../../lib/owner-privacy";
import {
  notFoundMetadata,
  previewMetadata,
  reviewLd,
  reviewPreview,
  siteUrl,
} from "../../../lib/seo";
import { createClient } from "../../../lib/supabase/server";
import { JsonLd } from "../../components/JsonLd";
import { ReviewView } from "./ReviewView";

type Props = { params: Promise<{ logId: string }> };

// Cached per request, so generateMetadata and the page share one lookup. The visitor's own
// client, so the database decides whether they can see it. Spoilers never reach the HTML.
const loadReview = cache(async (param: string) => {
  const logId = parseReviewParam(param);
  const client = await createClient();
  const found = logId === null ? null : await getReview(client, logId);
  if (!found) return null;
  return {
    review: withoutSpoilers(found),
    // A private author's review is never indexed and gets no card.
    ownerIsPrivate: await ownerIsPrivate(client, found.author.id),
  };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await loadReview((await params).logId);
  if (!loaded) return notFoundMetadata();
  const { review, ownerIsPrivate } = loaded;
  return previewMetadata(
    reviewPreview(
      siteUrl(),
      {
        logId: review.logId,
        username: review.author.username,
        titleName: review.title.name,
        rating: review.rating,
        // Words that are still being checked stay out of previews and structured data.
        review: isHeld(review.held) ? "" : review.review,
        containsSpoilers: review.containsSpoilers,
      },
      ownerIsPrivate,
    ),
  );
}

/** /review/{log id}: one review in full, with its likes and comments. */
export default async function ReviewPage({ params }: Props) {
  const loaded = await loadReview((await params).logId);
  if (!loaded) notFound();
  const { review, ownerIsPrivate } = loaded;
  const viewer = await loadViewer().catch(() => null);
  const comments = await getComments(await createClient(), { logId: review.logId });
  return (
    <>
      {ownerIsPrivate ? null : (
        <JsonLd
          data={reviewLd(siteUrl(), {
            logId: review.logId,
            username: review.author.username,
            rating: review.rating,
            // Null for a spoiler review: its words stay out of the structured data too.
            body: review.containsSpoilers || isHeld(review.held) ? null : review.review,
            title: review.title,
          })}
        />
      )}
      <ReviewView review={review} comments={comments} viewerId={viewer?.id ?? null} />
    </>
  );
}

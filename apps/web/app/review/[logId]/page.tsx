import { getComments, getReview, parseReviewParam, withoutSpoilers } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { ReviewView } from "./ReviewView";

type Props = { params: Promise<{ logId: string }> };

const DESCRIPTION_MAX = 160;

// Cached per request, so generateMetadata and the page share one lookup. The visitor's own
// client, so the database decides whether they can see it. Spoilers never reach the HTML.
const loadReview = cache(async (param: string) => {
  const logId = parseReviewParam(param);
  const review = logId === null ? null : await getReview(await createClient(), logId);
  return review && withoutSpoilers(review);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const review = await loadReview((await params).logId);
  if (!review) return { title: "Not found" };
  return {
    title: `@${review.author.username}'s review of ${review.title.name}`,
    description: Array.from(review.review).slice(0, DESCRIPTION_MAX).join("") || undefined,
  };
}

/** /review/{log id}: one review in full, with its likes and comments. */
export default async function ReviewPage({ params }: Props) {
  const review = await loadReview((await params).logId);
  if (!review) notFound();
  const viewer = await loadViewer().catch(() => null);
  const comments = await getComments(await createClient(), { logId: review.logId });
  return <ReviewView review={review} comments={comments} viewerId={viewer?.id ?? null} />;
}

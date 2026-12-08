"use client";

import { getReview } from "@screenbuff/db";
import { useState } from "react";
import { createClient } from "../../lib/supabase/browser";

/**
 * The words of a review, for a ReviewText or ReviewCard. The server leaves spoilers out of the
 * page (withoutSpoilers), so theirs are fetched when the cover is pressed.
 */
export function useReviewText(logId: number, initial: string) {
  const [fetched, setFetched] = useState<string | null>(null);

  async function reveal() {
    if (initial) return;
    try {
      const review = await getReview(createClient(), logId);
      setFetched(review?.review ?? "This review isn't here anymore.");
    } catch {
      setFetched("We couldn't load this review. Reload the page to try again.");
    }
  }

  return { text: initial || (fetched ?? "Loading..."), onReveal: () => void reveal() };
}

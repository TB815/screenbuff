"use client";

import { getReview } from "@screenbuff/db";
import { useState } from "react";
import { createClient } from "../../lib/supabase/browser";

/**
 * The words of a review, for a ReviewText or ReviewCard. The server leaves spoilers out of the
 * page (withoutSpoilers), so theirs are fetched when the cover is pressed. When that fails
 * the cover goes back, and `failed` is true.
 */
export function useReviewText(logId: number, initial: string) {
  const [fetched, setFetched] = useState<string | null>(null);

  const [failed, setFailed] = useState(false);

  async function onReveal() {
    if (initial) return;
    setFailed(false);
    try {
      const review = await getReview(createClient(), logId);
      setFetched(review?.review ?? "This review isn't here anymore.");
    } catch (error) {
      setFailed(true);
      throw error; // puts the cover back
    }
  }

  return { text: initial || (fetched ?? "Loading..."), onReveal, failed };
}

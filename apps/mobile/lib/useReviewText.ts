import { getReviewText } from "@screenbuff/db";
import { useState } from "react";
import { supabase } from "./supabase";

/**
 * The words of a review, for a ReviewText or ReviewCard, as on the web: spoilers are left out
 * (withoutSpoilers) and fetched when the cover is pressed. When that fails the cover goes back,
 * and `failed` is true.
 */
export function useReviewText(logId: number, initial: string) {
  const [fetched, setFetched] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function onReveal() {
    if (initial) return;
    setFailed(false);
    try {
      setFetched(await getReviewText(supabase(), logId));
    } catch (error) {
      setFailed(true);
      throw error; // puts the cover back
    }
  }

  return {
    text: initial || (fetched ?? "Loading..."),
    onReveal,
    error: failed ? "We couldn't load this review. Try again." : null,
  };
}

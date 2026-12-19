import type { ScreenbuffClient } from "./client";

/**
 * Which of these people are supporters, for the badge beside their names. Used where the names come
 * from a database function that doesn't say (title_reviews, feed): one lookup per page of results.
 * Never throws: if we can't tell, nobody gets a badge.
 */
export async function supporterIds(client: ScreenbuffClient, ids: string[]): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Set();
  try {
    const { data } = await client
      .from("profiles")
      .select("id")
      .eq("supporter", true)
      .in("id", unique);
    return new Set(data?.map((p) => p.id));
  } catch {
    return new Set();
  }
}

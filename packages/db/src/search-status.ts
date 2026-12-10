/** One half of a search: its results, undefined while it's running, or null when it failed. */
export type SearchHalf<T> = T[] | null | undefined;

/**
 * What to say about a search while its halves (the catalog's titles, and our own people and lists)
 * come in separately: "searching", "failed", "empty", or null when the results speak for
 * themselves. "Failed" means titles couldn't load, or a failure may be why there is nothing.
 */
export function searchStatus(
  titles: SearchHalf<unknown>,
  social: SearchHalf<unknown>,
): "searching" | "failed" | "empty" | null {
  if (titles === null) return "failed";
  if (titles === undefined) return "searching";
  if (titles.length > 0 || social?.length) return null;
  if (social === undefined) return "searching";
  return social === null ? "failed" : "empty";
}

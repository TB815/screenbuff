/**
 * What Home says when it has nothing to show: "empty" when there really is nothing, "failed"
 * when that may only be because something didn't load, or null when there is something.
 */
export function homeEmpty(counts: {
  rows: number;
  recent: number;
  feed: number;
  /** The catalog rows or the diary couldn't be loaded. */
  failed: boolean;
}): "empty" | "failed" | null {
  if (counts.rows + counts.recent + counts.feed > 0) return null;
  return counts.failed ? "failed" : "empty";
}

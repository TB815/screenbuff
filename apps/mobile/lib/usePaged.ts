import { useEffect, useRef, useState } from "react";

/**
 * A list that grows a page at a time with "Show more". `initial` is the first page; a fresh one
 * starts the list over. `loadMore` gets the last item showing, to carry on from.
 */
export function usePaged<T>(initial: T[], pageSize: number, loadMore: (last: T) => Promise<T[]>) {
  const [items, setItems] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === pageSize);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Counts first pages, so a next page asked for before the list started over is dropped.
  const run = useRef(0);

  useEffect(() => {
    run.current++;
    setItems(initial);
    setHasMore(initial.length === pageSize);
    setLoading(false);
    setFailed(false);
  }, [initial, pageSize]);

  async function showMore() {
    const last = items[items.length - 1];
    if (last === undefined) return;
    const mine = run.current;
    setLoading(true);
    setFailed(false);
    try {
      const next = await loadMore(last);
      if (mine !== run.current) return;
      setItems((current) => [...current, ...next]);
      setHasMore(next.length === pageSize);
    } catch {
      if (mine === run.current) setFailed(true);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }

  return { items, hasMore, loading, failed, showMore: () => void showMore() };
}

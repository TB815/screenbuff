import { firstPage, nextPage } from "@screenbuff/db";
import { useEffect, useRef, useState } from "react";

/**
 * A list that grows a page at a time with "Show more". `initial` is the first page; a fresh one
 * starts the list over. `keyOf` tells items apart, so none shows twice. `loadMore` gets the last
 * item received, to carry on from.
 */
export function usePaged<T>(
  initial: T[],
  pageSize: number,
  keyOf: (item: T) => string | number,
  loadMore: (last: T) => Promise<T[]>,
) {
  const [list, setList] = useState(() => firstPage(initial, pageSize));
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Counts first pages, so a next page asked for before the list started over is dropped.
  const run = useRef(0);
  // A ref, so a second tap counts as one even before the button shows it is busy.
  const busy = useRef(false);

  useEffect(() => {
    run.current++;
    busy.current = false;
    setList(firstPage(initial, pageSize));
    setLoading(false);
    setFailed(false);
  }, [initial, pageSize]);

  async function showMore() {
    const last = list.last;
    if (last === undefined || busy.current) return;
    busy.current = true;
    const mine = run.current;
    setLoading(true);
    setFailed(false);
    try {
      const next = await loadMore(last);
      if (mine !== run.current) return;
      setList((current) => nextPage(current, last, next, pageSize, keyOf));
    } catch {
      if (mine === run.current) setFailed(true);
    } finally {
      if (mine === run.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }

  return {
    items: list.items,
    hasMore: list.hasMore,
    loading,
    failed,
    showMore: () => void showMore(),
  };
}

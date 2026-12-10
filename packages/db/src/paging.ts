// Lists that grow a page at a time ("Show more"), shared by the web and the app.

type KeyOf<T> = (item: T) => string | number;

/** The list with its next page added, skipping anything already in it. */
export function appendPage<T>(current: T[], next: T[], keyOf: KeyOf<T>): T[] {
  const seen = new Set(current.map(keyOf));
  return [...current, ...next.filter((item) => !seen.has(keyOf(item)))];
}

/** A list so far, and where its next page starts. */
export type Paged<T> = {
  items: T[];
  /**
   * The last row received, which the next page carries on from. Not always the last one showing:
   * a page can end with rows that were already there.
   */
  last: T | undefined;
  hasMore: boolean;
};

/** The list at its first page (or started over). */
export function firstPage<T>(page: T[], pageSize: number): Paged<T> {
  return { items: page, last: page[page.length - 1], hasMore: page.length === pageSize };
}

/**
 * The list with the page after `from` added. If the list has moved on since that page was asked
 * for (it started over), the page is dropped.
 */
export function nextPage<T>(
  list: Paged<T>,
  from: T,
  page: T[],
  pageSize: number,
  keyOf: KeyOf<T>,
): Paged<T> {
  if (list.last !== from) return list;
  return {
    items: appendPage(list.items, page, keyOf),
    last: page[page.length - 1] ?? list.last,
    hasMore: page.length === pageSize,
  };
}

/**
 * The list once its first page has been loaded again: that page, then the older rows already
 * loaded. When the two don't meet (or there's nothing older), the list starts over.
 */
export function refreshFirstPage<T>(
  list: Paged<T>,
  fresh: T[],
  pageSize: number,
  keyOf: KeyOf<T>,
): Paged<T> {
  const end = fresh[fresh.length - 1];
  const meets = end === undefined ? -1 : list.items.findIndex((item) => keyOf(item) === keyOf(end));
  if (fresh.length < pageSize || meets === -1) return firstPage(fresh, pageSize);
  return { ...list, items: [...fresh, ...list.items.slice(meets + 1)] };
}

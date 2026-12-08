/** The list with its next page added, skipping anything already in it. */
export function appendPage<T>(current: T[], next: T[], keyOf: (item: T) => string | number): T[] {
  const seen = new Set(current.map(keyOf));
  return [...current, ...next.filter((item) => !seen.has(keyOf(item)))];
}

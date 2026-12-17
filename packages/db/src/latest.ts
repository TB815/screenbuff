/**
 * Tracks which of several overlapping requests is the newest, so a slow, older answer (say, a
 * filtered list that arrives after the filter was turned off) is dropped instead of shown.
 */
export function latestOnly() {
  let current = 0;
  return {
    /** Starts a request; keep the number and check it when the answer arrives. */
    start: () => ++current,
    /** Whether the request with this number is still the newest. */
    isCurrent: (n: number) => n === current,
    /** Makes every request in flight stale (for a change that needs no new request). */
    cancel: () => {
      current += 1;
    },
  };
}

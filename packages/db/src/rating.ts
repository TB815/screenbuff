/** The ten half-star steps, 0.5 to 5. */
export const RATING_STEPS: readonly number[] = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const MIN_RATING = 0.5;
const MAX_RATING = 5;

/** Rounds to the nearest half star and keeps the result between 0.5 and 5. */
export function clampRating(n: number): number {
  const rounded = Math.round(n * 2) / 2;
  return Math.min(MAX_RATING, Math.max(MIN_RATING, rounded));
}

/** "4.5", "4.0". */
export function formatRating(n: number): string {
  return n.toFixed(1);
}

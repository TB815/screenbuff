/** "4", "4.5": a star count as people say it, with ".0" dropped. */
export function starCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** "1 star", "4.5 stars": for spoken labels. */
export function starsText(n: number): string {
  return `${starCount(n)} ${n === 1 ? "star" : "stars"}`;
}

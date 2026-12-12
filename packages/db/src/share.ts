export type CardShape = "story" | "square" | "link";

export type CardRef =
  | { kind: "review"; logId: number }
  | { kind: "top5"; logId: number }
  | { kind: "list"; listId: number }
  | { kind: "favorites"; username: string; media: "movie" | "tv" }
  | { kind: "wrapped"; year: number; slide: number };

/** Where a card image lives. `siteUrl` is the app's own SITE_URL setting. */
export function cardUrl(siteUrl: string, card: CardRef, shape: CardShape): string {
  const base = siteUrl.replace(/\/+$/, "");
  let path: string;
  switch (card.kind) {
    case "review":
      path = `review/${card.logId}`;
      break;
    case "top5":
      path = `top5/${card.logId}`;
      break;
    case "list":
      path = `list/${card.listId}`;
      break;
    case "favorites":
      path = `favorites/${encodeURIComponent(card.username)}/${card.media}`;
      break;
    case "wrapped":
      path = `wrapped/${card.year}/${card.slide}`;
      break;
  }
  return `${base}/card/${path}?shape=${shape}`;
}

export const REVIEW_CARD_MAX = 280;

/** The review text for a card: none for spoilers or blanks, otherwise cut at a word boundary. */
export function reviewCardText(review: string | null, containsSpoilers: boolean): string | null {
  if (containsSpoilers || review === null) return null;
  const text = review.trim();
  if (text === "") return null;
  const chars = Array.from(text); // whole characters, so an emoji is never split
  if (chars.length <= REVIEW_CARD_MAX) return text;
  let end = REVIEW_CARD_MAX;
  if (!/\s/.test(chars[end] ?? "")) {
    let i = end;
    while (i > 0 && !/\s/.test(chars[i - 1] ?? "")) i -= 1;
    // Back up to the last space; one giant word is cut hard instead.
    if (i > 0) end = i;
  }
  return `${chars.slice(0, end).join("").trimEnd()}…`;
}

// What each share card draws, worked out from the loaded data. No React and no network (it only
// checks which emoji files exist), so it can be tested on its own: whatever isn't in these props
// can't end up in the picture.
import { APP_NAME } from "@screenbuff/config";
import {
  reviewCardText,
  type CardShape,
  type ListDetail,
  type LogCard,
  type TitleCard,
  type Top5CardPick,
  type WrappedSlide,
} from "@screenbuff/db";
import { emojiFile, looksLikeEmoji } from "./emoji";

export type CardKind = "review" | "top5" | "list" | "favorites" | "wrapped";

export const CARD_SIZES: Record<CardShape, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  link: { width: 1200, height: 630 },
};

/** `?shape=`: story, square or link. Anything else (or nothing) is a story. */
export function parseShape(value: string | null): CardShape {
  return value === "square" || value === "link" ? value : "story";
}

// The card fonts are their "latin" and "latin-ext" files. The drawing library (Satori) can't
// draw a character none of them has, so these are the characters they do have, found by drawing
// every candidate. Anything else is either an emoji (drawn from the bundled Twemoji files, see
// emoji.ts) or left out.
const DRAWABLE: readonly (number | readonly [number, number])[] = [
  [0x21, 0x7e], [0xa1, 0x17f], 0x18f, 0x192, [0x1a0, 0x1a1], [0x1af, 0x1b0], [0x1c4, 0x1ce],
  [0x1e6, 0x1e7], [0x1ea, 0x1eb], [0x1f4, 0x1f5], [0x1fa, 0x21b], [0x22a, 0x22d], [0x230, 0x233],
  0x237, 0x259, [0x2b9, 0x2ba], 0x2c7, 0x2c9, 0x2dd, 0x2f3, 0x2f7, [0x1e80, 0x1e85], 0x1e9e,
  [0x1ef2, 0x1ef9], [0x2013, 0x2014], [0x2018, 0x201a], [0x201c, 0x201e], 0x2020, 0x2022, 0x2026,
  [0x2032, 0x2033], [0x2039, 0x203a], 0x20a1, [0x20a3, 0x20a4], [0x20a6, 0x20a7], 0x20a9,
  [0x20ab, 0x20ae], [0x20b1, 0x20b2], 0x20b5, [0x20b9, 0x20ba], [0x20bc, 0x20bd], 0x20bf, 0x2113,
  0x2122, 0x2191, 0x2193, 0x2212, 0x2215,
]; // prettier-ignore

function isDrawableChar(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return DRAWABLE.some((r) => (typeof r === "number" ? cp === r : cp >= r[0] && cp <= r[1]));
}

/** True when every character of `text` can be drawn with the card fonts alone. */
export function isCardSafe(text: string): boolean {
  return Array.from(text).every((ch) => ch === " " || isDrawableChar(ch));
}

// Dashes the fonts lack, swapped for ones that look the same.
const SWAPS: Record<string, string> = {
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "-",
  "\u2015": "\u2014",
  "\u00a0": " ",
};

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

export type CardSegment =
  { kind: "text"; text: string } | { kind: "emoji"; text: string; file: string };

type Prepared = { segments: CardSegment[]; dropped: number; total: number };

function prepare(text: string): Prepared {
  const flat = text
    .normalize("NFC")
    .replace(/[\u2010-\u2012\u2015\u00a0]/gu, (ch) => SWAPS[ch] ?? ch)
    .replace(/\s+/gu, " ")
    .trim();
  const segments: CardSegment[] = [];
  let dropped = 0;
  let total = 0;
  const push = (piece: string) => {
    const last = segments[segments.length - 1];
    if (last?.kind === "text") last.text += piece;
    else segments.push({ kind: "text", text: piece });
  };
  for (const { segment } of segmenter.segment(flat)) {
    if (segment === " ") {
      push(" ");
      continue;
    }
    total += 1;
    // Text first: "©" or "™" are drawn by the fonts unless written as emoji (with FE0F).
    if (!segment.includes("\ufe0f") && Array.from(segment).every(isDrawableChar)) {
      push(segment);
      continue;
    }
    const file = looksLikeEmoji(segment) ? emojiFile(segment) : null;
    if (file) segments.push({ kind: "emoji", text: segment, file });
    else dropped += 1; // no font or emoji for it: left out
  }
  return { segments, dropped, total };
}

/** The text as runs of drawable text and emoji (each with its Twemoji file); the rest dropped. */
export function cardSegments(text: string): CardSegment[] {
  return prepare(text).segments;
}

function joined(segments: CardSegment[], max: number): string {
  // Leaving characters out can leave doubled or edge spaces behind.
  const text = segments
    .map((s) => s.text)
    .join("")
    .replace(/ {2,}/g, " ")
    .trim();
  const all = Array.from(segmenter.segment(text), (s) => s.segment);
  if (all.length <= max) return text;
  return `${all
    .slice(0, max - 1)
    .join("")
    .trimEnd()}…`;
}

/**
 * Text ready for a card: one line (any run of spaces or line breaks becomes one space), any
 * character the card can't draw left out (emoji stay; they're drawn from the bundled files), and
 * cut to `max` characters with "…". May be "" when nothing drawable is left.
 */
export function cardText(text: string, max: number): string {
  return joined(prepare(text).segments, max);
}

/**
 * Review text for a card, or null when more than a third of its characters can't be drawn (say,
 * a review in Arabic): then the card is rating-only, rather than showing a few stray words.
 */
export function cardReviewText(text: string, max: number): string | null {
  const { segments, dropped, total } = prepare(text);
  if (total === 0 || dropped * 3 > total) return null;
  const out = joined(segments, max);
  return out === "" ? null : out;
}

const POSTER_PATH = /^\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png)$/;

/** TMDB's w500 poster for a stored poster path, or null when there isn't a normal one. */
export function posterUrl(path: string | null): string | null {
  return path && POSTER_PATH.test(path) ? `https://image.tmdb.org/t/p/w500${path}` : null;
}

/** Response headers: only a card drawn without anyone's sign-in may be cached. */
export function cardHeaders(kind: CardKind, signedIn: boolean): Record<string, string> {
  return {
    "Content-Type": "image/png",
    "Cache-Control": signedIn ? "private, no-store" : "public, max-age=300, s-maxage=300",
    "Content-Disposition": `inline; filename="${APP_NAME.toLowerCase()}-${kind}.png"`,
  };
}

/** A poster, or the coloured title block drawn when there's no poster. */
export type CardPoster = { path: string | null; name: string; meta: string };

type Branding = { username: string; host: string };

export type ReviewCardProps = Branding & {
  kind: "review";
  heading: string;
  title: string;
  poster: CardPoster;
  rating: number | null;
  /** Null for a spoiler review, a removed review or no review: then nothing of it is drawn. */
  text: string | null;
  spoiler: boolean;
};

export type Top5CardProps = Branding & {
  kind: "top5";
  heading: string;
  title: string;
  picks: { rank: number; name: string; code: string }[];
};

export type ListCardProps = Branding & {
  kind: "list";
  name: string;
  countLabel: string;
  posters: CardPoster[];
};

export type FavoritesCardProps = Branding & {
  kind: "favorites";
  heading: string;
  posters: CardPoster[];
};

export type WrappedCardProps = Branding & {
  kind: "wrapped";
  tone: WrappedSlide["tone"];
  overline: string;
  value: string;
  /** The value is a rating: a star is drawn after it (the fonts have no ★). */
  star: boolean;
  label: string;
  sticker: string | null;
};

export type CardProps =
  ReviewCardProps | Top5CardProps | ListCardProps | FavoritesCardProps | WrappedCardProps;

const MAX = { username: 20, title: 90, poster: 40, list: 100, episode: 60, line: 80 } as const;

// Usernames are a–z, 0–9 and _ (the database's profiles_username_format check), so this only
// guards the length.
function username(name: string | null): string {
  return cardText(name ?? "", MAX.username);
}

function posterFor(title: TitleCard, season?: LogCard["season"]): CardPoster {
  const year = title.release_date?.slice(0, 4);
  const parts = [title.media_type === "tv" ? "SHOW" : "FILM"];
  if (season) parts.push(`SEASON ${season.season_number}`);
  else if (year) parts.push(year);
  return {
    path: posterUrl(title.poster_path),
    name: cardText(title.name, MAX.poster),
    meta: parts.join(" · "),
  };
}

/** Review card: a spoiler review keeps its rating and says Contains spoilers, never its text. */
export function reviewCardProps(log: LogCard, host: string): ReviewCardProps {
  const text = reviewCardText(log.review, log.containsSpoilers);
  const user = username(log.author.username);
  return {
    kind: "review",
    username: user,
    host,
    heading: `@${user} watched`,
    title: cardText(log.title.name, MAX.title),
    poster: posterFor(log.title, log.season),
    rating: log.rating,
    // Already cut to 280 characters; this only makes it drawable (it can only get shorter), or
    // drops it when most of it can't be drawn.
    text: text === null ? null : cardReviewText(text, 300),
    spoiler: log.containsSpoilers && !!log.review?.trim(),
  };
}

export function top5CardProps(log: LogCard, picks: Top5CardPick[], host: string): Top5CardProps {
  const user = username(log.author.username);
  return {
    kind: "top5",
    username: user,
    host,
    heading: `@${user}'s top 5 episodes`,
    title: cardText(log.title.name, MAX.title),
    picks: picks.slice(0, 5).map((p) => ({
      rank: p.rank,
      name: cardText(p.name ?? "", MAX.episode) || `Episode ${p.episodeNumber}`,
      code: `S${p.seasonNumber} E${p.episodeNumber}`,
    })),
  };
}

export function listCardProps(list: ListDetail, host: string): ListCardProps {
  const count = list.entries.length;
  return {
    kind: "list",
    username: username(list.owner.username),
    host,
    name: cardText(list.name, MAX.list) || "Untitled list",
    countLabel: `${count.toLocaleString("en-US")} ${count === 1 ? "title" : "titles"}`,
    posters: list.entries.slice(0, 4).map((e) => posterFor(e.title)),
  };
}

export function favoritesCardProps(
  name: string,
  media: "movie" | "tv",
  titles: TitleCard[],
  host: string,
): FavoritesCardProps {
  const user = username(name);
  const posters = titles.slice(0, 5).map((t) => posterFor(t));
  const what = media === "movie" ? "films" : "shows";
  return {
    kind: "favorites",
    username: user,
    host,
    heading:
      posters.length === 5 ? `@${user}'s five favorite ${what}` : `@${user}'s favorite ${what}`,
    posters,
  };
}

/** Wrapped slide `n` (1-based, as in the card's address), or null when there's no such slide. */
export function wrappedCardProps(
  slides: WrappedSlide[],
  n: number,
  name: string,
  host: string,
): WrappedCardProps | null {
  const slide = Number.isInteger(n) && n >= 1 ? slides[n - 1] : undefined;
  if (!slide) return null;
  const star = slide.value.endsWith("★");
  return {
    kind: "wrapped",
    username: username(name),
    host,
    tone: slide.tone,
    overline: cardText(slide.overline, 40),
    value: cardText(star ? slide.value.slice(0, -1) : slide.value, 24),
    star,
    label: cardText(slide.label, MAX.line),
    sticker: slide.sticker ? cardText(slide.sticker, 20) : null,
  };
}

// What each share card draws, worked out from the loaded data. Pure (no React, no network), so
// it can be tested on its own: whatever isn't in these props can't end up in the picture.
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

// The card fonts are the "latin" files only. Satori (the drawing library) goes online to fetch a
// font for any character they lack, and an emoji it can't fetch breaks the whole image. So any
// character outside what every card font has (checked by drawing each one) becomes "?".
const EXTRA_CHARS = new Set(
  [
    0x131, 0x152, 0x153, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2022,
    0x2026, 0x2032, 0x2033, 0x2039, 0x203a, 0x20ac, 0x2122, 0x2212,
  ].map((c) => String.fromCodePoint(c)),
);

function isSafeChar(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa1 && cp <= 0xff) || EXTRA_CHARS.has(ch);
}

/** True when every character of `text` can be drawn with the card fonts alone. */
export function isCardSafe(text: string): boolean {
  return Array.from(text).every(isSafeChar);
}

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

/**
 * Text ready for a card: one line (any run of spaces or line breaks becomes one space), each
 * character the fonts can't draw shown as "?", and cut to `max` characters with "…".
 */
export function cardText(text: string, max: number): string {
  const flat = text.normalize("NFC").replace(/\s+/gu, " ").trim();
  const out: string[] = [];
  for (const { segment } of segmenter.segment(flat)) {
    if (segment === " ") out.push(" ");
    else if (Array.from(segment).every(isSafeChar)) out.push(segment);
    else if (/^\p{Cc}+$/u.test(segment)) continue;
    else out.push("?");
  }
  if (out.length <= max) return out.join("");
  return `${out
    .slice(0, max - 1)
    .join("")
    .trimEnd()}…`;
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
    // Already cut to 280 characters; this only makes it drawable (it can only get shorter).
    text: text === null ? null : cardText(text, 300),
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
      name: cardText(p.name?.trim() ? p.name : `Episode ${p.episodeNumber}`, MAX.episode),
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
    name: cardText(list.name, MAX.list),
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
  return {
    kind: "favorites",
    username: user,
    host,
    heading: `@${user}'s five favorite ${media === "movie" ? "films" : "shows"}`,
    posters: titles.slice(0, 5).map((t) => posterFor(t)),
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

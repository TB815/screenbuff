// Search engines and link previews: when pages may be indexed, the tags every public page
// carries, and the structured data (JSON-LD). Everything here is plain functions so the privacy
// rules (private accounts, spoilers) can be tested without a browser.
import { imageUrl, personPath, titlePath } from "@screenbuff/catalog";
import { APP_NAME, APP_TAGLINE } from "@screenbuff/config";
import { cardUrl, reviewCardText } from "@screenbuff/db";
import type { Metadata } from "next";
import { publicEnv } from "./env";

type IndexingEnv = { SITE_INDEXING: boolean };

/**
 * The settings, or null when they are missing or invalid. CI builds the site with no settings at
 * all, and the root layout's metadata runs during that build, so these SEO helpers must not throw
 * there. Missing settings mean "not indexable" and the default site address; the Supabase
 * clients still fail loudly on their own.
 */
function settingsOrNull(): ReturnType<typeof publicEnv> | null {
  try {
    return publicEnv();
  } catch {
    return null;
  }
}

const DEFAULT_SITE_URL = "https://screenbuff.vercel.app";

/**
 * Whether search engines may index this deployment: only when SITE_INDEXING is on, and never on
 * a Vercel preview deployment. Off until the real domain is connected (see docs/runbook.md).
 */
export function indexable(
  env: IndexingEnv | null = settingsOrNull(),
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): boolean {
  return (env?.SITE_INDEXING ?? false) && vercelEnv !== "preview";
}

/** The site's own address with no trailing slash (the SITE_URL setting). */
export function siteUrl(): string {
  return (settingsOrNull()?.SITE_URL ?? DEFAULT_SITE_URL).replace(/\/+$/, "");
}

/** The robots tag for a page. `noindex` is for pages that must never be listed. */
export function pageRobots(
  noindex = false,
  env: IndexingEnv | null = settingsOrNull(),
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): { index: boolean; follow: boolean } {
  const allowed = !noindex && indexable(env, vercelEnv);
  return { index: allowed, follow: allowed };
}

export type PreviewImage = { url: string; width?: number; height?: number };

export type Preview = {
  /** The page's name, without the app name. */
  title: string;
  description?: string | undefined;
  /** The page's own path, which becomes the canonical link. */
  path: string;
  image?: PreviewImage | undefined;
  noindex?: boolean | undefined;
  ogType?: "website" | "article" | "profile" | "video.movie" | "video.tv_show" | undefined;
};

/** Title, description, canonical link, Open Graph, Twitter and robots tags for one page. */
export function previewMetadata(
  preview: Preview,
  env: IndexingEnv | null = settingsOrNull(),
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): Metadata {
  const fullTitle = `${preview.title} · ${APP_NAME}`;
  const description = preview.description ?? APP_TAGLINE;
  const images = preview.image ? [preview.image] : undefined;
  // A card is 1200 x 630 (wide); a poster or a face is not, so it gets the small preview.
  const wide = preview.image?.width === 1200;
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: preview.path },
    robots: pageRobots(preview.noindex ?? false, env, vercelEnv),
    openGraph: {
      type: preview.ogType ?? "website",
      siteName: APP_NAME,
      title: fullTitle,
      description,
      url: preview.path,
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images && wide ? "summary_large_image" : "summary",
      title: fullTitle,
      description,
      ...(images ? { images: images.map((i) => i.url) } : {}),
    },
  };
}

/** What a page that doesn't exist (or isn't yours to see) says: nothing to preview or index. */
export function notFoundMetadata(): Metadata {
  return { title: "Not found", robots: { index: false, follow: false } };
}

const CARD_SIZE = { width: 1200, height: 630 } as const;

function cardImage(url: string): PreviewImage {
  return { url, ...CARD_SIZE };
}

function oneLine(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length <= max
    ? chars.join("")
    : `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`;
}

// ---------------------------------------------------------------- per-page previews

/** A movie or show: the TMDB poster, when there is one. */
export function titlePreview(
  title: TitleRef & {
    overview: string | null;
    release_date: string | null;
    poster_path: string | null;
  },
  year: number | null,
): Preview {
  const poster = imageUrl(title.poster_path, "w500");
  return {
    title: year ? `${title.name} (${year})` : title.name,
    description: title.overview ? oneLine(title.overview, 200) : undefined,
    path: pathOf(title),
    image: poster ? { url: poster } : undefined,
    ogType: mediaOf(title) === "movie" ? "video.movie" : "video.tv_show",
  };
}

/** A person: their TMDB photo, when there is one. */
export function personPreview(person: {
  tmdb_id: number;
  name: string;
  biography: string | null;
  profile_path: string | null;
}): Preview {
  const photo = imageUrl(person.profile_path, "w500");
  return {
    title: person.name,
    description: person.biography
      ? oneLine(person.biography, 200)
      : `Films and shows with ${person.name} on ${APP_NAME}.`,
    path: personPath(person),
    image: photo ? { url: photo } : undefined,
    ogType: "profile",
  };
}

/** An idea on the feature board. */
export function ideaPreview(idea: { id: number; title: string; body: string | null }): Preview {
  return {
    title: idea.title,
    description: idea.body
      ? oneLine(idea.body, 200)
      : `An idea for ${APP_NAME}. Vote for it if you'd like it too.`,
    path: `/ideas/${idea.id}`,
  };
}

/**
 * A review. A spoiler review (or one whose text a moderator removed) never puts its words in the
 * description, and a private account's review is never indexed and gets no card.
 */
export function reviewPreview(
  site: string,
  review: {
    logId: number;
    username: string | null;
    titleName: string;
    rating: number | null;
    review: string | null;
    containsSpoilers: boolean;
  },
  ownerIsPrivate: boolean,
): Preview {
  const user = review.username ?? "someone";
  const text = ownerIsPrivate ? null : reviewCardText(review.review, review.containsSpoilers);
  const neutral =
    review.rating === null
      ? `@${user} logged ${review.titleName} on ${APP_NAME}.`
      : `@${user} rated ${review.titleName} ${review.rating}★ on ${APP_NAME}.`;
  return {
    title: `@${user}'s review of ${review.titleName}`,
    description: text ?? neutral,
    path: `/review/${review.logId}`,
    image: ownerIsPrivate
      ? undefined
      : cardImage(cardUrl(site, { kind: "review", logId: review.logId }, "link")),
    noindex: ownerIsPrivate,
    ogType: "article",
  };
}

/** A list. A private account's list is never indexed and gets no card. */
export function listPreview(
  site: string,
  list: {
    id: number;
    name: string;
    description: string | null;
    ownerUsername: string | null;
    count: number;
    path: string;
  },
  ownerIsPrivate: boolean,
): Preview {
  const noun = list.count === 1 ? "title" : "titles";
  return {
    title: list.name,
    description: list.description
      ? oneLine(list.description, 200)
      : `A list of ${list.count} ${noun} by @${list.ownerUsername ?? "someone"} on ${APP_NAME}.`,
    path: list.path,
    image: ownerIsPrivate
      ? undefined
      : cardImage(cardUrl(site, { kind: "list", listId: list.id }, "link")),
    noindex: ownerIsPrivate,
    ogType: "article",
  };
}

/**
 * A profile. Only a public profile the visitor can see is indexed and gets a card; a private,
 * blocked or suspended one never is, whoever is looking.
 */
export function profilePreview(
  site: string,
  profile: {
    username: string;
    displayName: string | null;
    bio: string | null;
    isPrivate: boolean;
    visible: boolean;
    /** Which Five Favorites card has something on it, if either. */
    favoritesMedia: "movie" | "tv" | null;
  },
): Preview {
  const open = profile.visible && !profile.isPrivate;
  const name = profile.displayName
    ? `${profile.displayName} (@${profile.username})`
    : `@${profile.username}`;
  return {
    title: name,
    description:
      open && profile.bio
        ? oneLine(profile.bio, 200)
        : `@${profile.username}'s films and shows on ${APP_NAME}.`,
    path: `/u/${profile.username}`,
    image:
      open && profile.favoritesMedia
        ? cardImage(
            cardUrl(
              site,
              { kind: "favorites", username: profile.username, media: profile.favoritesMedia },
              "link",
            ),
          )
        : undefined,
    noindex: !open,
    ogType: "profile",
  };
}

export const BEST_EPISODES_MIN_LISTS = 3;

/** The best-episodes page's heading: "The 5 best episodes of Harbor Lights, ranked by fans". */
export function bestEpisodesTitle(n: number, show: string): string {
  return `The ${n} best episodes of ${show}, ranked by fans`;
}

// ---------------------------------------------------------------- structured data (JSON-LD)

export type JsonLd = Record<string, unknown>;

/**
 * The JSON-LD to put on a page, or null when search engines aren't allowed in yet (indexing off,
 * or a preview deployment): no point describing pages nobody may list.
 */
export function jsonLdIfIndexable(
  data: JsonLd,
  env: IndexingEnv | null = settingsOrNull(),
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): string | null {
  return indexable(env, vercelEnv) ? jsonLdText(data) : null;
}

/**
 * JSON-LD as text that is safe inside a <script> tag: "<" is written as \u003c (so nothing can
 * close the tag early) and the two line-separator characters are escaped too.
 */
export function jsonLdText(data: JsonLd): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

// The database stores the kind as plain text; anything but "tv" is a movie.
type TitleRef = { media_type: string; tmdb_id: number; name: string };

function mediaOf(title: { media_type: string }): "movie" | "tv" {
  return title.media_type === "tv" ? "tv" : "movie";
}

function pathOf(title: TitleRef): string {
  return titlePath({ ...title, media_type: mediaOf(title) });
}

function schemaType(mediaType: string): "Movie" | "TVSeries" {
  return mediaType === "tv" ? "TVSeries" : "Movie";
}

/** Fewer ratings than this are too few to show as a star rating to search engines. */
export const MIN_RATINGS_FOR_STARS = 5;

export function titleLd(
  site: string,
  title: TitleRef & {
    overview: string | null;
    release_date: string | null;
    poster_path: string | null;
  },
  rating: { average: number; total: number } | null,
): JsonLd {
  const poster = imageUrl(title.poster_path, "w500");
  return {
    "@context": "https://schema.org",
    "@type": schemaType(title.media_type),
    name: title.name,
    url: `${site}${pathOf(title)}`,
    ...(title.overview ? { description: title.overview } : {}),
    ...(title.release_date ? { datePublished: title.release_date } : {}),
    ...(poster ? { image: poster } : {}),
    ...(rating && rating.total >= MIN_RATINGS_FOR_STARS
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(rating.average * 10) / 10,
            ratingCount: rating.total,
            bestRating: 5,
            worstRating: 0.5,
          },
        }
      : {}),
  };
}

export function personLd(
  site: string,
  person: {
    tmdb_id: number;
    name: string;
    profile_path: string | null;
    birthday: string | null;
  },
): JsonLd {
  const photo = imageUrl(person.profile_path, "w500");
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: person.name,
    url: `${site}${personPath(person)}`,
    ...(photo ? { image: photo } : {}),
    ...(person.birthday ? { birthDate: person.birthday } : {}),
  };
}

/** A review. Pass `body: null` for a spoiler review: its words are left out. */
export function reviewLd(
  site: string,
  review: {
    logId: number;
    username: string | null;
    rating: number | null;
    body: string | null;
    title: TitleRef;
  },
): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Review",
    url: `${site}/review/${review.logId}`,
    author: {
      "@type": "Person",
      name: `@${review.username ?? "someone"}`,
      ...(review.username ? { url: `${site}/u/${review.username}` } : {}),
    },
    ...(review.rating !== null
      ? {
          reviewRating: {
            "@type": "Rating",
            ratingValue: review.rating,
            bestRating: 5,
            worstRating: 0.5,
          },
        }
      : {}),
    ...(review.body ? { reviewBody: review.body } : {}),
    itemReviewed: {
      "@type": schemaType(review.title.media_type),
      name: review.title.name,
      url: `${site}${pathOf(review.title)}`,
    },
  };
}

export function bestEpisodesLd(
  site: string,
  show: string,
  showPath: string,
  episodes: { code: string; name: string }[],
): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Best episodes of ${show}, ranked by fans`,
    url: `${site}${showPath}/best-episodes`,
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    numberOfItems: episodes.length,
    itemListElement: episodes.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: `${e.code}: ${e.name}`,
    })),
  };
}

export function profileLd(
  site: string,
  profile: { username: string; displayName: string | null },
): JsonLd {
  const url = `${site}/u/${profile.username}`;
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url,
    mainEntity: {
      "@type": "Person",
      name: profile.displayName || `@${profile.username}`,
      alternateName: `@${profile.username}`,
      url,
    },
  };
}

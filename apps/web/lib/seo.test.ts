import { APP_NAME } from "@screenbuff/config";
import { describe, expect, it } from "vitest";
import {
  bestEpisodesLd,
  bestEpisodesTitle,
  indexable,
  jsonLdIfIndexable,
  jsonLdText,
  listPreview,
  pageRobots,
  personLd,
  previewMetadata,
  profileLd,
  profilePreview,
  reviewLd,
  ideaPreview,
  reviewPreview,
  titleLd,
  titlePreview,
} from "./seo";

const SITE = "https://screenbuff.vercel.app";

describe("indexable", () => {
  it("is off unless SITE_INDEXING is on", () => {
    expect(indexable({ SITE_INDEXING: false }, undefined)).toBe(false);
    expect(indexable({ SITE_INDEXING: true }, undefined)).toBe(true);
  });

  it("is never on for a preview deployment", () => {
    expect(indexable({ SITE_INDEXING: true }, "preview")).toBe(false);
    expect(indexable({ SITE_INDEXING: true }, "production")).toBe(true);
    expect(indexable({ SITE_INDEXING: true }, "development")).toBe(true);
  });
});

describe("pageRobots", () => {
  it("follows indexable() and the page's own noindex", () => {
    expect(pageRobots(false, { SITE_INDEXING: true }, undefined)).toEqual({
      index: true,
      follow: true,
    });
    expect(pageRobots(true, { SITE_INDEXING: true }, undefined)).toEqual({
      index: false,
      follow: false,
    });
    expect(pageRobots(false, { SITE_INDEXING: false }, undefined)).toEqual({
      index: false,
      follow: false,
    });
  });
});

describe("jsonLdText", () => {
  it("cannot be closed early by text inside it", () => {
    const text = jsonLdText({ name: '</script><script>alert("x")</script>', other: "a\u2028b" });
    expect(text).not.toContain("<");
    expect(text).not.toContain("\u2028");
    expect(JSON.parse(text)).toEqual({
      name: '</script><script>alert("x")</script>',
      other: "a\u2028b",
    });
  });
});

describe("jsonLdIfIndexable", () => {
  it("gives text only when search engines are allowed in", () => {
    expect(jsonLdIfIndexable({ a: 1 }, { SITE_INDEXING: true }, undefined)).toBe('{"a":1}');
    expect(jsonLdIfIndexable({ a: 1 }, { SITE_INDEXING: false }, undefined)).toBeNull();
    expect(jsonLdIfIndexable({ a: 1 }, { SITE_INDEXING: true }, "preview")).toBeNull();
  });
});

describe("structured data", () => {
  const movie = {
    media_type: "movie" as const,
    tmdb_id: 7,
    name: "Amélie Rêve",
    overview: "A story.",
    release_date: "2001-04-25",
    poster_path: "/p.jpg",
  };

  it("adds a rating to a title only with 5 or more ratings", () => {
    expect(titleLd(SITE, movie, { average: 4.2, total: 4 })).not.toHaveProperty("aggregateRating");
    expect(titleLd(SITE, movie, null)).not.toHaveProperty("aggregateRating");
    const rated = titleLd(SITE, movie, { average: 4.2, total: 5 });
    expect(rated).toMatchObject({
      "@type": "Movie",
      name: "Amélie Rêve",
      url: `${SITE}/movie/7-amelie-reve`,
      aggregateRating: { ratingValue: 4.2, ratingCount: 5, bestRating: 5, worstRating: 0.5 },
    });
    expect(titleLd(SITE, { ...movie, media_type: "tv" }, null)["@type"]).toBe("TVSeries");
  });

  it("describes a person", () => {
    expect(
      personLd(SITE, { tmdb_id: 3, name: "Jo Park", profile_path: "/j.jpg", birthday: "1980-01-02" }),
    ).toMatchObject({ "@type": "Person", name: "Jo Park", url: `${SITE}/person/3-jo-park` });
  });

  it("describes a review with its author, rating and title", () => {
    const ld = reviewLd(SITE, {
      logId: 9,
      username: "ana",
      rating: 4.5,
      body: "Lovely.",
      title: { media_type: "movie", tmdb_id: 7, name: "Amélie Rêve" },
    });
    expect(ld).toMatchObject({
      "@type": "Review",
      author: { "@type": "Person", name: "@ana" },
      reviewRating: { ratingValue: 4.5 },
      itemReviewed: { "@type": "Movie", name: "Amélie Rêve" },
      reviewBody: "Lovely.",
    });
    expect(reviewLd(SITE, { logId: 9, username: "ana", rating: null, body: null, title: { media_type: "tv", tmdb_id: 1, name: "X" } })).not.toHaveProperty("reviewBody");
  });

  it("lists the best episodes in rank order", () => {
    const ld = bestEpisodesLd(SITE, "Harbor Lights", "/tv/2-harbor-lights", [
      { code: "S1 E2", name: "Fog" },
      { code: "S2 E1", name: "Tide" },
    ]);
    expect(ld).toMatchObject({
      "@type": "ItemList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "S1 E2: Fog" },
        { "@type": "ListItem", position: 2, name: "S2 E1: Tide" },
      ],
    });
  });

  it("describes a profile page", () => {
    expect(profileLd(SITE, { username: "ana", displayName: "Ana" })).toMatchObject({
      "@type": "ProfilePage",
      url: `${SITE}/u/ana`,
      mainEntity: { "@type": "Person", name: "Ana", alternateName: "@ana" },
    });
  });
});

describe("bestEpisodesTitle", () => {
  it("says how many episodes are ranked", () => {
    expect(bestEpisodesTitle(5, "Harbor Lights")).toBe(
      "The 5 best episodes of Harbor Lights, ranked by fans",
    );
  });
});

const ON = { SITE_INDEXING: true };

describe("previewMetadata", () => {
  const base = { title: "Amélie Rêve (2025)", description: "A story.", path: "/movie/7-amelie-reve" };

  it("sets the title, canonical link, Open Graph and Twitter tags", () => {
    const meta = previewMetadata({ ...base, image: { url: "https://x.test/p.jpg" } }, ON, undefined);
    expect(meta.title).toEqual({ absolute: `Amélie Rêve (2025) · ${APP_NAME}` });
    expect(meta.alternates?.canonical).toBe("/movie/7-amelie-reve");
    expect(meta.openGraph).toMatchObject({
      title: `Amélie Rêve (2025) · ${APP_NAME}`,
      description: "A story.",
      url: "/movie/7-amelie-reve",
      images: [{ url: "https://x.test/p.jpg" }],
    });
    expect(meta.twitter).toMatchObject({ card: "summary", images: ["https://x.test/p.jpg"] });
    expect(meta.robots).toEqual({ index: true, follow: true });
  });

  it("uses the wide Twitter card for a 1200-wide share card and no image tags without one", () => {
    const wide = previewMetadata(
      { ...base, image: { url: "https://x.test/c.png", width: 1200, height: 630 } },
      ON,
      undefined,
    );
    expect(wide.twitter).toMatchObject({ card: "summary_large_image" });
    const none = previewMetadata(base, ON, undefined);
    expect(none.openGraph).not.toHaveProperty("images");
  });

  it("is noindex when the page says so, when indexing is off, and on previews", () => {
    expect(previewMetadata({ ...base, noindex: true }, ON, undefined).robots).toEqual({
      index: false,
      follow: false,
    });
    expect(previewMetadata(base, { SITE_INDEXING: false }, undefined).robots).toEqual({
      index: false,
      follow: false,
    });
    expect(previewMetadata(base, ON, "preview").robots).toEqual({ index: false, follow: false });
  });
});

describe("titlePreview", () => {
  it("uses the TMDB poster, and no image when there is no poster", () => {
    const title = {
      media_type: "movie",
      tmdb_id: 7,
      name: "Amélie Rêve",
      overview: "A story.",
      release_date: "2025-11-07",
      poster_path: "/p.jpg",
    };
    expect(titlePreview(title, 2025).image).toEqual({ url: "https://image.tmdb.org/t/p/w500/p.jpg" });
    expect(titlePreview(title, 2025).title).toBe("Amélie Rêve (2025)");
    expect(titlePreview({ ...title, poster_path: null }, null).image).toBeUndefined();
  });
});

describe("ideaPreview", () => {
  it("uses the idea's own words, kept to a line", () => {
    const p = ideaPreview({ id: 7, title: "A light mode", body: "For\nreading outside." });
    expect(p).toEqual({
      title: "A light mode",
      description: "For reading outside.",
      path: "/ideas/7",
    });
    const long = ideaPreview({ id: 7, title: "A light mode", body: "a".repeat(900) });
    expect(Array.from(long.description ?? "").length).toBe(200);
    expect(ideaPreview({ id: 7, title: "X", body: null }).description).toContain("Vote for it");
  });
});

describe("reviewPreview", () => {
  const review = {
    logId: 12,
    username: "ana",
    titleName: "Harbor Lights",
    rating: 4.5,
    review: "The lighthouse keeper did it, obviously.",
    containsSpoilers: false,
  };

  it("describes a public review with its text and the link card", () => {
    const p = reviewPreview(SITE, review, false);
    expect(p.description).toBe("The lighthouse keeper did it, obviously.");
    expect(p.image?.url).toBe(`${SITE}/card/review/12?shape=link`);
    expect(p.noindex).toBe(false);
  });

  it("never puts a spoiler review's words in the description", () => {
    const p = reviewPreview(SITE, { ...review, containsSpoilers: true }, false);
    expect(p.description).toBe(`@ana rated Harbor Lights 4.5★ on ${APP_NAME}.`);
    expect(p.description).not.toContain("lighthouse");
  });

  it("uses a neutral description when the text was removed or there is no rating", () => {
    expect(reviewPreview(SITE, { ...review, review: null, rating: null }, false).description).toBe(
      `@ana logged Harbor Lights on ${APP_NAME}.`,
    );
  });

  it("is noindex with no card, and no text, for a private account", () => {
    const p = reviewPreview(SITE, review, true);
    expect(p.noindex).toBe(true);
    expect(p.image).toBeUndefined();
    expect(p.description).not.toContain("lighthouse");
  });
});

describe("listPreview and profilePreview", () => {
  const list = {
    id: 4,
    name: "Cozy",
    description: null,
    ownerUsername: "ana",
    count: 1,
    path: "/list/4-cozy",
  };

  it("gives a list a card, unless its owner is private", () => {
    expect(listPreview(SITE, list, false).image?.url).toBe(`${SITE}/card/list/4?shape=link`);
    expect(listPreview(SITE, list, false).description).toBe(
      `A list of 1 title by @ana on ${APP_NAME}.`,
    );
    const hidden = listPreview(SITE, list, true);
    expect(hidden.noindex).toBe(true);
    expect(hidden.image).toBeUndefined();
  });

  const profile = {
    username: "ana",
    displayName: "Ana",
    bio: "Cinema.",
    isPrivate: false,
    visible: true,
    favoritesMedia: "movie" as const,
  };

  it("gives a public profile the favorites card, and a private or unseen one nothing", () => {
    expect(profilePreview(SITE, profile).image?.url).toBe(
      `${SITE}/card/favorites/ana/movie?shape=link`,
    );
    expect(profilePreview(SITE, profile).noindex).toBe(false);
    for (const hidden of [
      { ...profile, isPrivate: true },
      { ...profile, visible: false },
    ]) {
      const p = profilePreview(SITE, hidden);
      expect(p.noindex).toBe(true);
      expect(p.image).toBeUndefined();
      expect(p.description).not.toContain("Cinema");
    }
    expect(profilePreview(SITE, { ...profile, favoritesMedia: null }).image).toBeUndefined();
  });
});

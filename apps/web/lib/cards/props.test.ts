import type { ListDetail, LogCard, TitleCard, WrappedSlide } from "@screenbuff/db";
import { describe, expect, it } from "vitest";
import {
  cardHeaders,
  cardReviewText,
  cardSegments,
  cardText,
  favoritesCardProps,
  isCardSafe,
  listCardProps,
  parseShape,
  posterUrl,
  reviewCardProps,
  top5CardProps,
  wrappedCardProps,
} from "./props";

const host = "screenbuff.vercel.app";

const title: TitleCard = {
  id: 1,
  media_type: "movie",
  tmdb_id: 900000003,
  name: "Amélie Rêve",
  slug: "amelie-reve",
  poster_path: null,
  release_date: "2026-03-01",
};

function log(overrides: Partial<LogCard> = {}): LogCard {
  return {
    logId: 7,
    kind: "movie",
    author: { id: "u1", username: "dana", display_name: "Dana", avatar_url: null },
    title,
    season: null,
    rating: 4.5,
    review: "Quiet and lovely.",
    containsSpoilers: false,
    ...overrides,
  };
}

/** Every string anywhere in the props, so a test can say some text appears nowhere. */
function allText(value: unknown): string {
  return JSON.stringify(value);
}

describe("parseShape", () => {
  it("defaults to story and knows the three shapes", () => {
    expect(parseShape(null)).toBe("story");
    expect(parseShape("story")).toBe("story");
    expect(parseShape("square")).toBe("square");
    expect(parseShape("link")).toBe("link");
    expect(parseShape("poster")).toBe("story");
  });
});

describe("cardText", () => {
  it("keeps Latin text, accents and typographic punctuation", () => {
    expect(cardText("Amélie Rêve — “quiet”…", 100)).toBe("Amélie Rêve — “quiet”…");
  });

  it("keeps Latin Extended letters (the latin-ext font files)", () => {
    for (const name of ["Tōkyō Story", "Kieślowski", "Łódź", "Şahin Ağa", "Dvořák"]) {
      expect(cardText(name, 100)).toBe(name);
      expect(isCardSafe(name)).toBe(true);
    }
    // A non-breaking hyphen (missing from the fonts) becomes a plain one.
    expect(cardText("Spider\u2011Man", 100)).toBe("Spider-Man");
  });

  it("keeps emoji as image pieces from the bundled Twemoji files", () => {
    const segments = cardSegments("Loved it 😍👍🏽🇺🇸");
    const emoji = segments.filter((s) => s.kind === "emoji");
    expect(emoji.map((s) => s.text)).toEqual(["😍", "👍🏽", "🇺🇸"]);
    expect(emoji.map((s) => (s.kind === "emoji" ? s.file : ""))).toEqual([
      "1f60d",
      "1f44d-1f3fd",
      "1f1fa-1f1f8",
    ]);
    expect(cardText("Loved it 😍👍🏽🇺🇸", 100)).toBe("Loved it 😍👍🏽🇺🇸");
    // A family (ZWJ sequence) too.
    expect(cardSegments("👩\u200d👩\u200d👧")).toEqual([
      { kind: "emoji", text: "👩\u200d👩\u200d👧", file: "1f469-200d-1f469-200d-1f467" },
    ]);
  });

  it("leaves out what it can't draw, rather than showing ?", () => {
    expect(cardText("hi مرحبا there", 100)).toBe("hi there");
    expect(cardText("日本語 עברית \u0000", 100)).toBe("");
    // A made-up emoji sequence with no file is dropped too.
    expect(cardText("ok \u{1f600}\u200d\u{1f680}", 100)).toBe("ok");
  });

  it("makes a review rating-only when more than a third can't be drawn", () => {
    expect(cardReviewText("هذا الفيلم رائع جدا", 300)).toBeNull();
    expect(cardReviewText("Great film, شكرا", 300)).toBe("Great film,");
    expect(cardReviewText("Lovely 😍", 300)).toBe("Lovely 😍");
  });

  it("puts everything on one line and cuts long text with an ellipsis", () => {
    expect(cardText("a\n\nb\tc", 100)).toBe("a b c");
    const cut = cardText("x".repeat(300), 100);
    expect(Array.from(cut)).toHaveLength(100);
    expect(cut.endsWith("…")).toBe(true);
  });
});

describe("posterUrl", () => {
  it("uses TMDB at w500 for a normal poster path, and nothing otherwise", () => {
    expect(posterUrl("/abc123.jpg")).toBe("https://image.tmdb.org/t/p/w500/abc123.jpg");
    expect(posterUrl(null)).toBeNull();
    expect(posterUrl("//evil.example/x.jpg")).toBeNull();
    expect(posterUrl("/../x.jpg")).toBeNull();
  });
});

describe("cardHeaders", () => {
  it("caches only cards drawn without a sign-in", () => {
    expect(cardHeaders("review", false)).toEqual({
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "Content-Disposition": 'inline; filename="screenbuff-review.png"',
    });
    expect(cardHeaders("wrapped", true)["Cache-Control"]).toBe("private, no-store");
  });
});

describe("reviewCardProps (cards_hide_spoilers)", () => {
  it("draws the review text when there are no spoilers", () => {
    const props = reviewCardProps(log(), host);
    expect(props.text).toBe("Quiet and lovely.");
    expect(props.spoiler).toBe(false);
    expect(props.username).toBe("dana");
    expect(props.host).toBe(host);
    expect(props.poster.meta).toBe("FILM · 2026");
  });

  it("never carries a spoiler review's text, only the rating and Contains spoilers", () => {
    const secret = "The ferryman was her father all along";
    const props = reviewCardProps(log({ review: secret, containsSpoilers: true }), host);
    expect(props.text).toBeNull();
    expect(props.spoiler).toBe(true);
    expect(props.rating).toBe(4.5);
    expect(allText(props)).not.toContain("ferryman");
    expect(props).toMatchSnapshot();
  });

  it("gives a removed review (text gone) a rating-only card", () => {
    const props = reviewCardProps(log({ review: null, containsSpoilers: true }), host);
    expect(props.text).toBeNull();
    expect(props.spoiler).toBe(false);
    expect(props.rating).toBe(4.5);
  });

  it("cuts a 20,000-character review to 280 characters", () => {
    const props = reviewCardProps(log({ review: "word ".repeat(4000) }), host);
    expect(Array.from(props.text ?? "").length).toBeLessThanOrEqual(281);
    expect(props.text?.endsWith("…")).toBe(true);
  });

  it("keeps long titles and a 20-character username inside the card", () => {
    const props = reviewCardProps(
      log({
        title: { ...title, name: "T".repeat(300) },
        author: { id: "u1", username: "a".repeat(20), display_name: null, avatar_url: null },
      }),
      host,
    );
    expect(Array.from(props.title).length).toBeLessThanOrEqual(90);
    expect(props.username).toBe("a".repeat(20));
  });

  it("names the season for a season log", () => {
    const props = reviewCardProps(
      log({
        kind: "season",
        title: { ...title, media_type: "tv", name: "Harbor Lights", release_date: "2025-09-12" },
        season: { season_number: 2, name: "Season 2" },
      }),
      host,
    );
    expect(props.poster.meta).toBe("SHOW · SEASON 2");
  });
});

describe("top5CardProps", () => {
  it("lists the picks with their episode codes", () => {
    const props = top5CardProps(
      log({ kind: "show", title: { ...title, media_type: "tv", name: "Harbor Lights" } }),
      [
        { rank: 1, seasonNumber: 2, episodeNumber: 7, name: "The Lighthouse Keeper" },
        { rank: 2, seasonNumber: 1, episodeNumber: 4, name: null },
      ],
      host,
    );
    expect(props.heading).toBe("@dana's top 5 episodes");
    expect(props.title).toBe("Harbor Lights");
    expect(props.picks).toEqual([
      { rank: 1, name: "The Lighthouse Keeper", code: "S2 E7" },
      { rank: 2, name: "Episode 4", code: "S1 E4" },
    ]);
  });
});

describe("listCardProps", () => {
  it("shows up to four posters, the name and the count", () => {
    const entries = Array.from({ length: 6 }, (_, i) => ({
      position: i + 1,
      note: null,
      addedAt: "",
      addedBy: null,
      title: { ...title, id: i + 1, name: `Film ${i + 1}` },
    }));
    const list = {
      id: 3,
      name: "N".repeat(300),
      owner: { id: "u1", username: "dana", display_name: null, avatar_url: null },
      entries,
    } as unknown as ListDetail;
    const props = listCardProps(list, host);
    expect(props.posters).toHaveLength(4);
    expect(props.countLabel).toBe("6 titles");
    expect(Array.from(props.name).length).toBeLessThanOrEqual(100);
  });

  it("says 1 title for one", () => {
    const list = {
      id: 3,
      name: "Solo",
      owner: { id: "u1", username: "dana", display_name: null, avatar_url: null },
      entries: [{ position: 1, note: null, addedAt: "", addedBy: null, title }],
    } as unknown as ListDetail;
    expect(listCardProps(list, host).countLabel).toBe("1 title");
  });
});

describe("favoritesCardProps", () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ ...title, id: i + 1 }));

  it("says five only when there are five", () => {
    expect(favoritesCardProps("dana", "movie", five, host).heading).toBe(
      "@dana's five favorite films",
    );
    expect(favoritesCardProps("dana", "tv", five, host).heading).toBe(
      "@dana's five favorite shows",
    );
    expect(favoritesCardProps("dana", "movie", [title], host).heading).toBe(
      "@dana's favorite films",
    );
    expect(favoritesCardProps("dana", "tv", five.slice(0, 3), host).heading).toBe(
      "@dana's favorite shows",
    );
  });
});

describe("text the fonts can't draw, in names", () => {
  it("drops it from titles, leaving the block without a title when nothing is left", () => {
    const props = reviewCardProps(log({ title: { ...title, name: "東京物語" } }), host);
    expect(props.title).toBe("");
    expect(props.poster.name).toBe("");
    expect(reviewCardProps(log({ title: { ...title, name: "Tōkyō Story" } }), host).title).toBe(
      "Tōkyō Story",
    );
  });

  it("gives an Arabic review a rating-only card", () => {
    const props = reviewCardProps(log({ review: "هذا الفيلم رائع جدا حقا" }), host);
    expect(props.text).toBeNull();
    expect(props.spoiler).toBe(false);
    expect(props.rating).toBe(4.5);
  });

  it("falls back for a list name or episode name with nothing drawable", () => {
    const list = {
      id: 3,
      name: "قائمة",
      owner: { id: "u1", username: "dana", display_name: null, avatar_url: null },
      entries: [],
    } as unknown as ListDetail;
    expect(listCardProps(list, host).name).toBe("Untitled list");
    const top5 = top5CardProps(
      log({ kind: "show" }),
      [{ rank: 1, seasonNumber: 1, episodeNumber: 3, name: "第三話" }],
      host,
    );
    expect(top5.picks[0]?.name).toBe("Episode 3");
  });
});

describe("wrappedCardProps", () => {
  const slides: WrappedSlide[] = [
    { tone: "accent", overline: "Your 2026", value: "42", label: "movies and shows logged" },
    { tone: "surface", overline: "Your top rated", value: "4.5★", label: "Amélie Rêve" },
  ];

  it("picks the slide by its 1-based number, and none out of range", () => {
    expect(wrappedCardProps(slides, 1, "dana", host)?.value).toBe("42");
    expect(wrappedCardProps(slides, 0, "dana", host)).toBeNull();
    expect(wrappedCardProps(slides, 3, "dana", host)).toBeNull();
  });

  it("draws the star as a shape, since the fonts have no star", () => {
    const props = wrappedCardProps(slides, 2, "dana", host);
    expect(props?.value).toBe("4.5");
    expect(props?.star).toBe(true);
  });
});

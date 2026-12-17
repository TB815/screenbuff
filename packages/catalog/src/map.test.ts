import { describe, expect, it } from "vitest";
import movie from "../fixtures/movie.json";
import tv from "../fixtures/tv.json";
import tvSeasons from "../fixtures/tv-seasons.json";
import person from "../fixtures/person.json";
import searchMulti from "../fixtures/search-multi.json";
import trending from "../fixtures/trending-all-week.json";
import providers from "../fixtures/watch-providers-movie.json";
import simpsons from "../fixtures/tv-36-seasons.json";
import {
  mapListResults,
  mapMovie,
  mapPersonCredits,
  mapProviders,
  mapSearchResults,
  mapShow,
  planSeasonRequests,
} from "./map.ts";

describe("mapMovie", () => {
  const b = mapMovie(movie);
  it("maps title fields", () => {
    expect(b.title.media_type).toBe("movie");
    expect(b.title.tmdb_id).toBe(693134);
    expect(b.title.name).toBe("Dune: Part Two");
    expect(b.title.slug).toBe("dune-part-two");
    expect(b.title.release_date).toBe("2024-02-27");
    expect(b.title.runtime_minutes).toBe(167);
    expect(b.title.genres).toContain("Science Fiction");
    expect(b.title.certification).toBe("PG-13");
    expect(b.title.number_of_seasons).toBeNull();
    expect(b.title.trailer_youtube_key).toMatch(/^[\w-]{11}$/);
    expect(b.seasons).toEqual([]);
    expect(b.episodes).toEqual([]);
  });
  it("keeps at most 30 cast, ordered", () => {
    const cast = b.credits.filter((c) => c.kind === "cast");
    expect(cast.length).toBe(30);
    expect(cast[0]!.sort_order).toBe(0);
    expect(cast[0]!.role).not.toBe("");
  });
  it("keeps wanted crew only, including the director", () => {
    const crew = b.credits.filter((c) => c.kind === "crew");
    expect(crew.some((c) => c.role === "Director")).toBe(true);
    const allowed = new Set([
      "Director", "Screenplay", "Writer", "Story", "Novel", "Director of Photography", "Original Music Composer", "Editor",
    ]);
    expect(crew.every((c) => allowed.has(c.role))).toBe(true);
  });
  it("lists every credited person in people", () => {
    const ids = new Set(b.people.map((p) => p.tmdb_id));
    expect(b.credits.every((c) => ids.has(c.person_tmdb_id))).toBe(true);
    expect(ids.size).toBe(b.people.length);
  });
  it("sends complete title objects (null, not undefined)", () => {
    expect(Object.values(b.title).every((v) => v !== undefined)).toBe(true);
    expect(Object.keys(b.title).sort()).toEqual(
      ["adult", "backdrop_path", "budget", "certification", "genres", "last_air_date", "media_type", "name", "number_of_seasons",
        "original_language", "original_name", "overview", "popularity", "poster_path", "release_date", "revenue", "runtime_minutes",
        "slug", "status", "tagline", "tmdb_id", "trailer_youtube_key"].sort(),
    );
  });
  it("prefers an official YouTube trailer, falls back to any trailer, else null", () => {
    const v = (results: unknown[]) => mapMovie({ ...movie, videos: { results } }).title.trailer_youtube_key;
    expect(
      v([
        { key: "a", site: "YouTube", type: "Trailer", official: false },
        { key: "b", site: "YouTube", type: "Trailer", official: true },
      ]),
    ).toBe("b");
    expect(v([{ key: "a", site: "YouTube", type: "Trailer", official: false }])).toBe("a");
    expect(v([{ key: "a", site: "Vimeo", type: "Trailer", official: true }])).toBeNull();
  });
  it("takes the first non-empty US certification", () => {
    const rd = { results: [{ iso_3166_1: "US", release_dates: [{ certification: "" }, { certification: "R" }, { certification: "PG" }] }] };
    expect(mapMovie({ ...movie, release_dates: rd }).title.certification).toBe("R");
    expect(mapMovie({ ...movie, release_dates: { results: [] } }).title.certification).toBeNull();
  });
});

describe("mapShow", () => {
  const b = mapShow(tv, tvSeasons);
  it("maps title fields", () => {
    expect(b.title.media_type).toBe("tv");
    expect(b.title.name).toBe("Breaking Bad");
    expect(b.title.release_date).toBe("2008-01-20");
    expect(b.title.last_air_date).toBe("2013-09-29");
    expect(b.title.certification).toBe("TV-MA");
    expect(b.title.runtime_minutes).toBe(tv.episode_run_time[0] ?? null);
    expect(b.title.number_of_seasons).toBe(5);
    expect(b.title.budget).toBeNull();
  });
  it("includes both seasons and every fetched episode", () => {
    expect(b.seasons.map((s) => s.season_number)).toEqual([1, 2]);
    expect(b.episodes.length).toBe(tvSeasons.reduce((n, s) => n + s.episodes.length, 0));
    for (const e of b.episodes) {
      expect(typeof e.tmdb_id).toBe("number");
      expect(typeof e.season_number).toBe("number");
      expect(typeof e.episode_number).toBe("number");
    }
    expect(b.seasons[0]!.episode_count).toBe(7);
  });
  it("credits the creator and aggregate cast", () => {
    const creators = b.credits.filter((c) => c.role === "Creator");
    expect(creators.length).toBeGreaterThan(0);
    expect(b.credits.some((c) => c.kind === "cast" && c.role === "Walter White")).toBe(true);
    const ids = new Set(b.people.map((p) => p.tmdb_id));
    expect(b.credits.every((c) => ids.has(c.person_tmdb_id))).toBe(true);
  });
  it("keeps season 0 but sorts it last", () => {
    const specials = { season_number: 0, name: "Specials", overview: "", air_date: null, poster_path: null, episodes: [
      { id: 1, season_number: 0, episode_number: 1, name: "S", overview: "", air_date: null, runtime: null, still_path: null },
    ] };
    const withSpecials = mapShow(
      { ...tv, seasons: [{ season_number: 0, name: "Specials", episode_count: 1 }, ...tv.seasons] },
      [specials, ...tvSeasons],
    );
    expect(withSpecials.seasons.map((s) => s.season_number)).toEqual([1, 2, 0]);
    expect(withSpecials.episodes.map((e) => e.season_number)).toEqual([1, 1, 1, 2, 2, 2, 0]);
  });
  it("includes a fetched season even if the show's season list lacks it", () => {
    const b2 = mapShow({ ...tv, seasons: [] }, tvSeasons);
    expect(b2.seasons.map((s) => s.season_number)).toEqual([1, 2]);
  });
});

describe("planSeasonRequests", () => {
  it("planSeasonRequests_batches_by_20", () => {
    const nums = Array.from({ length: 37 }, (_, i) => i);
    const groups = planSeasonRequests(nums);
    expect(groups.map((g) => g.length)).toEqual([20, 17]);
    const seen = groups.flat().map((s) => Number(s.replace("season/", "")));
    expect(seen.sort((a, b) => a - b)).toEqual(nums);
    expect(groups[0]![0]).toBe("season/0");
  });
  it("handles the 36-season fixture and empty input", () => {
    const nums = simpsons.seasons.map((s) => s.season_number);
    expect(planSeasonRequests(nums).flat().length).toBe(nums.length);
    expect(planSeasonRequests([])).toEqual([]);
  });
});

describe("mapPersonCredits", () => {
  const r = mapPersonCredits(person);
  it("maps the person", () => {
    expect(r.person.tmdb_id).toBe(17419);
    expect(r.person.name).toBe("Bryan Cranston");
    expect(r.person.slug).toBe("bryan-cranston");
    expect(r.person.known_for_department).toBe("Acting");
    expect(r.person.adult).toBe(false);
  });
  it("carries TMDB's adult flag on the person", () => {
    expect(mapPersonCredits({ ...person, adult: true }).person.adult).toBe(true);
  });
  it("makes unique title stubs and one credit per entry", () => {
    expect(r.stubs.every((s) => s.kind === "title" && s.media_type)).toBe(true);
    const keys = r.stubs.map((s) => `${s.media_type}:${s.tmdb_id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(r.credits.length).toBe(person.combined_credits.cast.length + person.combined_credits.crew.length);
    expect(r.credits.every((c) => c.person_tmdb_id === 17419)).toBe(true);
    expect(r.credits.some((c) => c.kind === "crew" && c.role !== "")).toBe(true);
  });
});

describe("mapSearchResults", () => {
  const r = mapSearchResults(searchMulti);
  it("drops adult results and keeps a person", () => {
    expect(r.some((s) => s.name === "Fake Adult Result")).toBe(false);
    expect(r.length).toBe(searchMulti.results.length - 1);
    const p = r.find((s) => s.kind === "person")!;
    expect(p.name).toBe("Bryan Cranston");
    expect(p.poster_path).toBeTruthy();
    expect(p.media_type).toBeUndefined();
  });
  it("maps shows and movies", () => {
    const t = r.find((s) => s.kind === "title")!;
    expect(["movie", "tv"]).toContain(t.media_type);
    expect(t.name).toBeTruthy();
  });
  it("drops unknown media types", () => {
    expect(mapSearchResults({ results: [{ id: 1, media_type: "collection", name: "x" }] })).toEqual([]);
  });
});

describe("mapListResults", () => {
  it("maps trending/all", () => {
    const r = mapListResults(trending);
    expect(r.length).toBe(trending.results.length);
    expect(r.every((s) => s.kind === "title")).toBe(true);
  });
  it("uses the media hint when items lack media_type", () => {
    const r = mapListResults({ results: [{ id: 5, title: "A", poster_path: null, release_date: "2025-01-01", popularity: 1 }] }, "movie");
    expect(r).toEqual([
      { kind: "title", media_type: "movie", tmdb_id: 5, name: "A", poster_path: null, release_date: "2025-01-01", popularity: 1 },
    ]);
  });
  it("drops items with no media type and adult items", () => {
    expect(mapListResults({ results: [{ id: 5, title: "A" }] })).toEqual([]);
    expect(mapListResults({ results: [{ id: 5, title: "A", adult: true }] }, "movie")).toEqual([]);
  });
});

describe("mapProviders", () => {
  it("maps provider rows", () => {
    const r = mapProviders(providers);
    expect(r.length).toBe(providers.results.length);
    expect(r[0]).toEqual({
      id: providers.results[0]!.provider_id,
      name: providers.results[0]!.provider_name,
      logo_path: providers.results[0]!.logo_path,
      display_priority: providers.results[0]!.display_priority,
    });
  });
});

const WATCH = {
  "watch/providers": {
    results: {
      US: {
        flatrate: [{ provider_id: 8, provider_name: "Netflix", display_priority: 1 }],
        ads: [{ provider_id: 300, provider_name: "Pluto TV", display_priority: 9 }],
        rent: [{ provider_id: 2, provider_name: "Apple TV", display_priority: 3 }],
        buy: [{ provider_id: 2, provider_name: "Apple TV", display_priority: 3 }],
      },
      GB: { flatrate: [{ provider_id: 39, provider_name: "Now TV", display_priority: 1 }] },
    },
  },
};
const WATCH_ROWS = [
  { provider_id: 8, provider_name: "Netflix", kind: "stream", display_priority: 1 },
  { provider_id: 300, provider_name: "Pluto TV", kind: "stream", display_priority: 9 },
  { provider_id: 2, provider_name: "Apple TV", kind: "rent", display_priority: 3 },
  { provider_id: 2, provider_name: "Apple TV", kind: "buy", display_priority: 3 },
];

describe("where to watch in title bundles", () => {
  it("movie bundle carries US availability", () => {
    expect(mapMovie({ ...movie, ...WATCH }).availability).toEqual(WATCH_ROWS);
  });

  it("show bundle carries US availability", () => {
    expect(mapShow({ ...tv, ...WATCH }, tvSeasons).availability).toEqual(WATCH_ROWS);
  });

  it("a title TMDB lists nowhere in the US has none", () => {
    expect(mapShow({ ...tv, "watch/providers": { results: {} } }, tvSeasons).availability).toEqual([]);
    expect(mapMovie({ ...movie, "watch/providers": { results: { GB: { flatrate: [] } } } }).availability).toEqual([]);
  });

  it("a response without its where-to-watch part says nothing (null), not nowhere", () => {
    expect(mapMovie({ ...movie, "watch/providers": undefined }).availability).toBeNull();
    expect(mapShow({ ...tv, "watch/providers": null }, tvSeasons).availability).toBeNull();
  });
});

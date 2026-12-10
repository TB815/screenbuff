import { describe, expect, it, vi } from "vitest";
import type { CatalogStub } from "@screenbuff/catalog";
import { fakeImportDb, fakeTmdb, matchDeps, movie, tmdbCalls, bundleFor } from "./fakes.ts";
import { matchKey, matchTitle, normalizeName } from "./match.ts";

const stub = (
  tmdbId: number,
  name: string,
  year: number | null,
  media: "movie" | "tv" = "movie",
): CatalogStub => ({
  kind: "title",
  media_type: media,
  tmdb_id: tmdbId,
  name,
  poster_path: null,
  release_date: year === null ? null : `${year}-06-01`,
  popularity: 1,
});

describe("normalizeName / matchKey", () => {
  it("lowercases, strips accents and punctuation", () => {
    expect(normalizeName("  Amélie Rêve: The Film! ")).toBe("amelie reve the film");
    expect(normalizeName("1917")).toBe("1917");
  });

  it("keeps names with no Latin letters instead of emptying them", () => {
    expect(normalizeName("千と千尋の神隠し")).toBe("千と千尋の神隠し");
  });

  it("builds the shared cache key from the normalized name and year", () => {
    expect(matchKey(movie("Amélie Rêve", 2025))).toBe("letterboxd:amelie reve|2025");
    expect(matchKey(movie("Untitled", null))).toBe("letterboxd:untitled|");
    expect(matchKey({ media: "tv", name: "Harbor Lights", year: 2025 })).toBe(
      "tv:harbor lights|2025",
    );
  });
});

describe("matchTitle", () => {
  it("tmdb_id_matches_through_ensure_title", async () => {
    const deps = matchDeps({ known: { "movie:603": 42 } });
    expect(await matchTitle(deps, movie("The Matrix", 1999, { tmdbId: 603 }))).toBe(42);
    expect(tmdbCalls(deps.tmdb!)).toEqual([]);
  });

  it("tmdb_id_fetches_a_missing_title", async () => {
    const tmdb = fakeTmdb({ movie: vi.fn(async (id: number) => bundleFor("movie", id)) });
    const deps = matchDeps({ tmdb });
    const id = await matchTitle(deps, movie("The Matrix", 1999, { tmdbId: 603 }));
    expect(id).toBe(5000);
    expect(tmdb.movie).toHaveBeenCalledWith(603);
  });

  it("imdb_id_matches_through_find", async () => {
    const tmdb = fakeTmdb({
      findByImdb: vi.fn(async () => ({ media: "tv" as const, tmdbId: 1396 })),
      show: vi.fn(async (id: number) => bundleFor("tv", id)),
    });
    const deps = matchDeps({ tmdb });
    const id = await matchTitle(deps, {
      media: "tv",
      name: "Breaking Bad",
      year: 2008,
      imdbId: "tt0903747",
    });
    expect(id).toBe(5000);
    expect(tmdb.findByImdb).toHaveBeenCalledWith("tt0903747");
    expect(tmdb.show).toHaveBeenCalledWith(1396);
  });

  it("cache_hit_skips_tmdb", async () => {
    const tmdb = fakeTmdb();
    const db = fakeImportDb({ cache: { "letterboxd:heat|1995": 77 } });
    const deps = matchDeps({ tmdb, db });
    expect(await matchTitle(deps, movie("Heat", 1995))).toBe(77);
    expect(tmdbCalls(tmdb)).toEqual([]);
  });

  it("local_title_matches_by_name_and_year", async () => {
    const tmdb = fakeTmdb();
    const db = fakeImportDb({
      local: [
        { id: 9, tmdbId: 900000001, media: "movie", name: "The Long Intermission", year: 2026 },
      ],
    });
    const deps = matchDeps({ tmdb, db });
    expect(await matchTitle(deps, movie("The Long Intermission", 2026))).toBe(9);
    expect(tmdbCalls(tmdb)).toEqual([]);
  });

  it("letterboxd_year_off_by_one_matches", async () => {
    const tmdb = fakeTmdb({
      searchMovie: vi.fn(async (_q: string, year: number | null) =>
        year === null ? [stub(11, "Other Film", 2000), stub(12, "Heat", 1996)] : [],
      ),
      movie: vi.fn(async (id: number) => bundleFor("movie", id)),
    });
    const db = fakeImportDb();
    const deps = matchDeps({ tmdb, db });
    const id = await matchTitle(deps, movie("Heat", 1995));
    expect(id).toBe(5000);
    expect(tmdb.movie).toHaveBeenCalledWith(12);
    // The match is remembered for everyone.
    expect(db.cache.get("letterboxd:heat|1995")).toBe(5000);
  });

  it("accepts a search result whose name differs only in accents and case", async () => {
    const tmdb = fakeTmdb({
      searchMovie: vi.fn(async () => [stub(21, "AMELIE reve", 2025)]),
      movie: vi.fn(async (id: number) => bundleFor("movie", id)),
    });
    const deps = matchDeps({ tmdb });
    expect(await matchTitle(deps, movie("Amélie Rêve", 2025))).toBe(5000);
  });

  it("letterboxd_different_title_unmatched", async () => {
    const tmdb = fakeTmdb({
      searchMovie: vi.fn(async () => [stub(31, "Heat 2", 1995), stub(32, "Heat", 1990)]),
    });
    const db = fakeImportDb();
    const deps = matchDeps({ tmdb, db });
    expect(await matchTitle(deps, movie("Heat", 1995))).toBeNull();
    expect(tmdb.movie).not.toHaveBeenCalled();
    expect(db.saveMatch).not.toHaveBeenCalled();
  });

  it("searches shows for TV items", async () => {
    const tmdb = fakeTmdb({
      searchShow: vi.fn(async () => [stub(41, "Harbor Lights", 2025, "tv")]),
      show: vi.fn(async (id: number) => bundleFor("tv", id)),
    });
    const deps = matchDeps({ tmdb });
    expect(await matchTitle(deps, { media: "tv", name: "Harbor Lights", year: 2025 })).toBe(5000);
    expect(tmdb.searchMovie).not.toHaveBeenCalled();
  });

  it("does not search by name when there is no year", async () => {
    const tmdb = fakeTmdb();
    const deps = matchDeps({ tmdb });
    expect(await matchTitle(deps, movie("Heat", null))).toBeNull();
    expect(tmdbCalls(tmdb)).toEqual([]);
  });

  it("without TMDB, only the catalog, the cache and local titles match", async () => {
    const db = fakeImportDb({
      cache: { "letterboxd:heat|1995": 77 },
      local: [
        { id: 9, tmdbId: 900000001, media: "movie", name: "The Long Intermission", year: 2026 },
      ],
    });
    const deps = matchDeps({ tmdb: null, db, known: { "movie:603": 42 } });
    expect(await matchTitle(deps, movie("The Matrix", 1999, { tmdbId: 603 }))).toBe(42);
    expect(await matchTitle(deps, movie("Heat", 1995))).toBe(77);
    expect(await matchTitle(deps, movie("The Long Intermission", 2025))).toBe(9);
    expect(await matchTitle(deps, movie("Unknown", 2001, { tmdbId: 1, imdbId: "tt1" }))).toBeNull();
  });

  it("an unknown tmdb id falls through to the other rungs", async () => {
    const tmdb = fakeTmdb({
      movie: vi.fn(async () => {
        const { TmdbError } = await import("@screenbuff/catalog");
        throw new TmdbError(404, "nope");
      }),
    });
    const db = fakeImportDb({ cache: { "letterboxd:heat|1995": 77 } });
    expect(await matchTitle(matchDeps({ tmdb, db }), movie("Heat", 1995, { tmdbId: 1 }))).toBe(77);
  });

  it("a TMDB failure throws, so the caller can mark the item failed", async () => {
    const tmdb = fakeTmdb(); // every call answers 500
    await expect(matchTitle(matchDeps({ tmdb }), movie("Heat", 1995))).rejects.toThrow();
    await expect(
      matchTitle(matchDeps({ tmdb: fakeTmdb() }), movie("Heat", 1995, { tmdbId: 949 })),
    ).rejects.toThrow("tmdb_unavailable");
  });
});

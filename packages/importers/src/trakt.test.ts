import { describe, expect, it } from "vitest";
import { ImportFileError, parseExport, type ImportBundle, type ImportItem } from "./index.ts";
import { readFixtureFolder, zipFiles } from "./test-helpers.ts";

// Trakt days follow the device's time zone; these tests read them as if it were UTC.
process.env.TZ = "UTC";

type Log = Extract<ImportItem, { kind: "log" }>;
const files = () => readFixtureFolder("trakt");
const load = (f: Record<string, Uint8Array | string> = files()): ImportBundle =>
  parseExport("trakt", "trakt.zip", zipFiles(f));
const logs = (b: ImportBundle) => b.items.filter((i): i is Log => i.kind === "log");

describe("trakt", () => {
  const b = load();

  it("makes one log per watched movie on last_watched_at, regardless of plays", () => {
    const movies = logs(b).filter((l) => l.title.media === "movie");
    expect(movies).toHaveLength(2);
    expect(movies[0]).toMatchObject({
      ref: "trakt:watched-movies:1001",
      watchedOn: "2026-03-01", // 23:30 UTC, read on a UTC device
      dated: true,
      title: {
        media: "movie",
        tmdbId: 900000001,
        imdbId: "tt9000001",
        name: "The Long Intermission",
        year: 2026,
      },
    });
  });

  it("halves ratings and joins them onto the watched log", () => {
    expect(logs(b).find((l) => l.title.name === "The Long Intermission")?.rating).toBe(4.5);
    expect(logs(b).find((l) => l.title.name === "Amélie Rêve")?.rating).toBeNull();
    expect(logs(b).find((l) => l.title.name === "Harbor Lights")?.rating).toBe(3.5);
  });

  it("makes a show log plus an episodes item", () => {
    const show = logs(b).find((l) => l.title.name === "Harbor Lights");
    expect(show).toMatchObject({
      ref: "trakt:watched-shows:2001",
      watchedOn: "2026-05-03",
      title: { media: "tv", tmdbId: 900000002 },
    });
    const eps = b.items.filter((i) => i.kind === "episodes");
    expect(eps).toEqual([
      {
        kind: "episodes",
        ref: "trakt:episodes:2001",
        title: expect.objectContaining({ media: "tv", name: "Harbor Lights" }),
        episodes: [
          { season: 1, episode: 1, watchedOn: "2026-05-01" },
          { season: 1, episode: 2, watchedOn: "2026-05-02" },
          { season: 2, episode: 1, watchedOn: "2026-05-03" },
        ],
      },
    ]);
  });

  it("reads watchlists", () => {
    const wl = b.items.filter((i) => i.kind === "watchlist");
    expect(wl).toEqual([
      {
        kind: "watchlist",
        ref: "trakt:watchlist-movies:1003",
        title: {
          media: "movie",
          tmdbId: 900000099,
          imdbId: "tt9000099",
          name: "The Unmade Picture",
          year: 2024,
        },
        addedOn: "2026-06-01",
      },
      expect.objectContaining({ ref: "trakt:watchlist-shows:2001", addedOn: "2026-06-02" }),
    ]);
  });

  it("makes an undated log for a rating with no watched entry", () => {
    const only = JSON.stringify([
      {
        rated_at: "2026-02-02T01:00:00.000Z",
        rating: 10,
        type: "movie",
        movie: { title: "Solo", year: 2020, ids: { trakt: 7, imdb: "tt7", tmdb: 70 } },
      },
    ]);
    const r = load({ "ratings-movies.json": only });
    expect(logs(r)).toEqual([
      expect.objectContaining({
        ref: "trakt:ratings-movies:7",
        dated: false,
        watchedOn: "2026-02-02",
        rating: 5,
      }),
    ]);
  });

  it("finds files at any depth, ignores unknown files, and reads a single json", () => {
    const nested: Record<string, Uint8Array | string> = {
      "readme.txt": "x",
      "other/stuff.json": '{"a":1}',
    };
    for (const [k, v] of Object.entries(files())) nested[`export/data/${k}`] = v;
    expect(load(nested)).toEqual(b);
    const single = parseExport("trakt", "watched-movies.json", files()["watched-movies.json"]!);
    expect(single.items).toHaveLength(2);
  });

  it("skips episode/season ratings and counts bad entries", () => {
    const text = JSON.stringify([
      {
        rated_at: "2026-01-01T00:00:00Z",
        rating: 8,
        type: "episode",
        episode: { season: 1, number: 1, ids: { trakt: 9 } },
        show: { title: "S", year: 2020, ids: { trakt: 8 } },
      },
      { rated_at: "2026-01-01T00:00:00Z", rating: 8, type: "show" },
    ]);
    const r = load({
      "ratings-shows.json": text,
      "watched-movies.json": files()["watched-movies.json"]!,
    });
    expect(r.items).toHaveLength(2);
    expect(r.skipped).toEqual([
      { reason: "episode_rating", count: 1 },
      { reason: "bad_row", count: 1 },
    ]);
    // With nothing left to import, the file is refused rather than starting an empty import.
    expect(() => load({ "ratings-shows.json": text, "watched-movies.json": "[]" })).toThrow(
      ImportFileError,
    );
  });

  it("rejects a zip with nothing from Trakt", () => {
    expect(() => parseExport("trakt", "x.zip", zipFiles({ "a.json": "{}" }))).toThrow(
      ImportFileError,
    );
  });
});

describe("trakt days in the person's time zone", () => {
  it("puts a 9 pm New York watch on that evening's day, not the next UTC day", () => {
    const watched = JSON.stringify([
      {
        plays: 1,
        last_watched_at: "2026-03-02T02:00:00.000Z",
        movie: { title: "Late Show", year: 2026, ids: { trakt: 7001, tmdb: 900000001 } },
      },
    ]);
    const before = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      const bundle = parseExport("trakt", "watched-movies.json", new TextEncoder().encode(watched));
      expect(logs(bundle)[0]?.watchedOn).toBe("2026-03-01");
    } finally {
      process.env.TZ = before;
    }
  });
});

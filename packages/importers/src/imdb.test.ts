import { describe, expect, it } from "vitest";
import { ImportFileError, parseExport, type ImportItem } from "./index.ts";
import { readFixture } from "./test-helpers.ts";

type Log = Extract<ImportItem, { kind: "log" }>;
const enc = new TextEncoder();

describe("imdb", () => {
  const ratings = parseExport("imdb", "ratings.csv", readFixture("imdb-ratings.csv"));
  const logs = ratings.items.filter((i): i is Log => i.kind === "log");
  const byName = (n: string) => logs.find((l) => l.title.name === n);

  it("halves ratings: 10 -> 5, 1 -> 0.5, 7 -> 3.5", () => {
    expect(byName("The Long Intermission")?.rating).toBe(5);
    expect(byName("Amélie Rêve")?.rating).toBe(0.5);
    expect(byName("Harbor Lights")?.rating).toBe(3.5);
  });

  it("maps title types and ids", () => {
    expect(byName("Harbor Lights")?.title).toEqual({
      media: "tv",
      imdbId: "tt9000002",
      name: "Harbor Lights",
      year: 2025,
    });
    expect(byName("Harbor Lights Miniseries")?.title.media).toBe("tv");
    expect(byName("The Long Intermission")?.title.media).toBe("movie");
    expect(byName("The Long Intermission")?.ref).toBe("imdb:rating:tt9000001");
  });

  it("uses Date Rated as an undated watch date", () => {
    expect(byName("The Long Intermission")).toMatchObject({
      watchedOn: "2026-03-05",
      dated: false,
      review: null,
      rewatch: false,
      liked: false,
    });
  });

  it("counts episode ratings as skipped instead of importing them", () => {
    expect(logs).toHaveLength(4);
    expect(ratings.skipped).toEqual([{ reason: "episode_rating", count: 1 }]);
  });

  it("reads the watchlist file", () => {
    const b = parseExport("imdb", "WATCHLIST.csv", readFixture("imdb-watchlist.csv"));
    expect(b.items).toEqual([
      {
        kind: "watchlist",
        ref: "imdb:watchlist:tt9000001",
        title: { media: "movie", imdbId: "tt9000001", name: "The Long Intermission", year: 2026 },
        addedOn: "2026-02-01",
      },
      expect.objectContaining({ ref: "imdb:watchlist:tt9000002", addedOn: "2026-02-02" }),
    ]);
    expect(b.skipped).toEqual([]);
  });

  it("counts unsupported types and bad rows", () => {
    const text = [
      "Const,Your Rating,Date Rated,Title,URL,Title Type,Year",
      "tt1,8,2026-01-01,A Game,u,videoGame,2020",
      "tt2,x,2026-01-01,Bad Rating,u,movie,2020",
      ",5,2026-01-01,No Id,u,movie,2020",
      "tt3,6,2026-01-01,Good,u,movie,2020",
    ].join("\n");
    const b = parseExport("imdb", "r.csv", enc.encode(text));
    expect(b.items).toHaveLength(1);
    expect(b.skipped).toEqual([
      { reason: "unsupported_type", count: 1 },
      { reason: "bad_row", count: 2 },
    ]);
    // With nothing left to import, the file is refused rather than starting an empty import.
    const none = text.split("\n").slice(0, 4).join("\n");
    expect(() => parseExport("imdb", "r.csv", enc.encode(none))).toThrow(ImportFileError);
  });

  it("rejects a file that is not an IMDb export", () => {
    expect(() => parseExport("imdb", "x.csv", enc.encode("Date,Name,Year\n"))).toThrow(
      ImportFileError,
    );
  });
});

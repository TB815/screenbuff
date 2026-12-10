import { strFromU8, unzipSync, zipSync } from "fflate";
import { parseExport } from "@screenbuff/importers";
import { describe, expect, it } from "vitest";
import { buildExportZip, exportFileName, type ExportData } from "./export";

const TRICKY = 'Loved it, truly.\nShe said "wow", twice.\r\nLast line';

function sample(): ExportData {
  const log = (over: Partial<ExportData["logs"][number]>): ExportData["logs"][number] => ({
    kind: "movie",
    name: "Heat",
    year: 1995,
    media: "movie",
    tmdb_id: 949,
    season_number: null,
    watched_through_season: null,
    rating: 4.5,
    review: null,
    contains_spoilers: false,
    is_rewatch: false,
    liked: false,
    watched_on: "2026-11-01",
    logged_at: "2026-11-02T10:00:00+00:00",
    source: "app",
    ...over,
  });
  return {
    profile: {
      username: "alice",
      display_name: "Alice",
      bio: null,
      is_private: false,
      joined: "2026-10-01T00:00:00+00:00",
    },
    logs: [
      log({}),
      log({
        name: "Alien",
        year: 1979,
        tmdb_id: 348,
        rating: 4,
        review: TRICKY,
        is_rewatch: true,
        watched_on: "2026-11-03",
      }),
      log({ name: "Brazil", year: 1985, tmdb_id: 68, rating: null, watched_on: "2026-11-04" }),
      log({
        kind: "show",
        name: "Harbor Lights",
        year: 2024,
        media: "tv",
        tmdb_id: 900000002,
        rating: 3.5,
        review: "tv, review",
        watched_on: "2026-11-05",
      }),
      log({
        kind: "season",
        name: "Harbor Lights",
        year: 2024,
        media: "tv",
        tmdb_id: 900000002,
        season_number: 2,
        rating: 5,
        watched_on: "2026-11-06",
      }),
    ],
    top5: [
      {
        name: "Harbor Lights",
        year: 2024,
        tmdb_id: 900000002,
        episodes: [{ rank: 1, season: 1, episode: 2, episode_name: "Fog", note: "the, best" }],
      },
    ],
    favorites: [{ media: "movie", position: 1, name: "Heat", year: 1995, tmdb_id: 949 }],
    watchlist: [
      { name: "Stalker", year: 1979, media: "movie", tmdb_id: 1398, added_on: "2026-10-20" },
      { name: "Severance", year: 2022, media: "tv", tmdb_id: 95396, added_on: "2026-10-21" },
    ],
    lists: [
      {
        name: 'Best of: the "Year"?',
        description: "My, picks",
        is_ranked: true,
        is_collaborative: true,
        owner: "alice",
        is_mine: true,
        created_at: "2026-11-01T00:00:00+00:00",
        entries: [
          {
            position: 1,
            name: "Alien",
            year: 1979,
            media: "movie",
            tmdb_id: 348,
            note: "first, note",
            added_at: "2026-11-01T00:00:00+00:00",
          },
        ],
      },
      {
        name: "Best of: the Year",
        description: null,
        is_ranked: false,
        is_collaborative: true,
        owner: "bob",
        is_mine: false,
        created_at: "2026-11-01T00:00:00+00:00",
        entries: [],
      },
    ],
    comments: [],
    likes: { reviews: [], lists: [] },
    following: [],
    followers: [],
    streaming_services: ["Lantern+"],
    notification_settings: [],
  };
}

/** The zip's files as text, without the byte order mark each CSV starts with. */
function files(zip: Uint8Array): Record<string, string> {
  return Object.fromEntries(
    Object.entries(unzipSync(zip)).map(([name, bytes]) => [
      name,
      strFromU8(bytes).replace(/^\uFEFF/, ""),
    ]),
  );
}

describe("exportFileName", () => {
  it("names the zip after the day", () => {
    expect(exportFileName("2026-12-10")).toBe("screenbuff-export-2026-12-10.zip");
  });
});

describe("buildExportZip", () => {
  it("holds the documented files", () => {
    const names = Object.keys(files(buildExportZip(sample(), "2026-12-10"))).sort();
    expect(names).toEqual(
      [
        "README.txt",
        "data.json",
        "diary.csv",
        "lists/best-of-the-year-by-bob.csv",
        "lists/best-of-the-year.csv",
        "ratings.csv",
        "reviews.csv",
        "shows.csv",
        "top5.csv",
        "watched.csv",
        "watchlist-shows.csv",
        "watchlist.csv",
      ].sort(),
    );
  });

  it("starts every CSV with a UTF-8 byte order mark, so Excel shows accents", () => {
    const all = unzipSync(buildExportZip(sample(), "2026-12-10"));
    const csvs = Object.entries(all).filter(([name]) => name.endsWith(".csv"));
    expect(csvs.length).toBeGreaterThan(5);
    for (const [, bytes] of csvs) expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect([...all["data.json"]!.slice(0, 1)]).toEqual([0x7b]); // "{", no mark
  });

  it("writes data.json exactly as given", () => {
    const data = sample();
    const out = files(buildExportZip(data, "2026-12-10"));
    expect(JSON.parse(out["data.json"] ?? "")).toEqual(data);
  });

  it("uses the Letterboxd headers, with the URI and tags empty", () => {
    const out = files(buildExportZip(sample(), "2026-12-10"));
    expect(out["diary.csv"]?.split("\n")[0]).toBe(
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
    );
    expect(out["reviews.csv"]?.split("\n")[0]).toBe(
      "Date,Name,Year,Letterboxd URI,Rating,Review,Rewatch,Tags,Watched Date",
    );
    expect(out["diary.csv"]).toContain("2026-11-02,Heat,1995,,4.5,,,2026-11-01");
    expect(out["diary.csv"]).toContain(",Alien,1979,,4,Yes,,2026-11-03");
  });

  it("keeps shows out of the movie files", () => {
    const out = files(buildExportZip(sample(), "2026-12-10"));
    expect(out["diary.csv"]).not.toContain("Harbor Lights");
    // Reading the export back in leaves shows.csv alone, even picked on its own.
    const bundle = parseExport("letterboxd", "export.zip", buildExportZip(sample(), "2026-12-10"));
    expect(bundle.items.some((i) => i.title.name === "Harbor Lights")).toBe(false);
    const shows = unzipSync(buildExportZip(sample(), "2026-12-10"))["shows.csv"]!;
    expect(() => parseExport("letterboxd", "shows.csv", shows)).toThrow();
    expect(out["watchlist.csv"]).not.toContain("Severance");
    expect(out["shows.csv"]).toContain("Harbor Lights");
    expect(out["watchlist-shows.csv"]).toContain("Severance");
  });

  it("csv_escapes_reviews: commas, quotes and newlines survive", () => {
    const out = files(buildExportZip(sample(), "2026-12-10"));
    const parsed = parseExport("letterboxd", "export.zip", buildExportZip(sample(), "2026-12-10"));
    const alien = parsed.items.find((i) => i.kind === "log" && i.title.name === "Alien");
    // Letterboxd parser folds line endings to \n; everything else is byte for byte.
    expect(alien?.kind === "log" && alien.review).toBe(TRICKY.replace(/\r\n/g, "\n"));
    expect(out["reviews.csv"]).toContain('"Loved it, truly.\nShe said ""wow"", twice.');
  });

  it("export_roundtrips_through_letterboxd_parser: movie logs, ratings, reviews, watchlist, lists", () => {
    const bundle = parseExport("letterboxd", "export.zip", buildExportZip(sample(), "2026-12-10"));
    expect(bundle.skipped).toEqual([]);

    const logs = bundle.items.flatMap((i) => (i.kind === "log" ? [i] : []));
    expect(
      logs
        .map((l) => ({
          name: l.title.name,
          year: l.title.year,
          watchedOn: l.watchedOn,
          dated: l.dated,
          rating: l.rating,
          review: l.review,
          rewatch: l.rewatch,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    ).toEqual([
      {
        name: "Alien",
        year: 1979,
        watchedOn: "2026-11-03",
        dated: true,
        rating: 4,
        review: TRICKY.replace(/\r\n/g, "\n"),
        rewatch: true,
      },
      {
        name: "Brazil",
        year: 1985,
        watchedOn: "2026-11-04",
        dated: true,
        rating: null,
        review: null,
        rewatch: false,
      },
      {
        name: "Heat",
        year: 1995,
        watchedOn: "2026-11-01",
        dated: true,
        rating: 4.5,
        review: null,
        rewatch: false,
      },
    ]);

    const watchlist = bundle.items.flatMap((i) => (i.kind === "watchlist" ? [i] : []));
    expect(watchlist.map((w) => [w.title.name, w.title.year, w.addedOn])).toEqual([
      ["Stalker", 1979, "2026-10-20"],
    ]);

    expect(bundle.lists.map((l) => [l.name, l.description])).toEqual([
      ['Best of: the "Year"?', "My, picks"],
      ["Best of: the Year", null],
    ]);
    const entries = bundle.items.flatMap((i) => (i.kind === "list_entry" ? [i] : []));
    expect(entries.map((e) => [e.title.name, e.position, e.note])).toEqual([
      ["Alien", 1, "first, note"],
    ]);
  });

  it("ratings come back through ratings.csv itself", () => {
    const all = unzipSync(buildExportZip(sample(), "2026-12-10"));
    // Keep only ratings.csv: no diary, reviews or watched file to lean on.
    const onlyRatings = zipSync({ "ratings.csv": all["ratings.csv"]! });
    const bundle = parseExport("letterboxd", "ratings.zip", onlyRatings);
    const logs = bundle.items.flatMap((i) => (i.kind === "log" ? [i] : []));
    expect(
      logs
        .map((l) => [l.title.name, l.title.year, l.rating])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["Alien", 1979, 4],
      ["Heat", 1995, 4.5],
    ]);
  });

  it("watched.csv lists each movie once, dated by the last watch", () => {
    const data = sample();
    data.logs.push({ ...data.logs[0]!, watched_on: "2026-11-20", is_rewatch: true });
    const out = files(buildExportZip(data, "2026-12-10"));
    expect(out["watched.csv"]?.trimEnd().split("\n")).toEqual([
      "Date,Name,Year,Letterboxd URI",
      "2026-11-20,Heat,1995,",
      "2026-11-03,Alien,1979,",
      "2026-11-04,Brazil,1985,",
    ]);
  });

  it("keeps two same-day logs of one film apart, reviewed one first", () => {
    const data = sample();
    data.logs = [
      { ...data.logs[0]!, review: null, rating: 2 },
      { ...data.logs[0]!, review: "second viewing", rating: 3, is_rewatch: true },
    ];
    const bundle = parseExport("letterboxd", "export.zip", buildExportZip(data, "2026-12-10"));
    const logs = bundle.items.flatMap((i) => (i.kind === "log" ? [i] : []));
    expect(logs.map((l) => [l.rating, l.review, l.rewatch]).sort()).toEqual([
      [2, null, false],
      [3, "second viewing", true],
    ]);
  });

  it("builds a zip for someone with nothing logged", () => {
    const empty: ExportData = {
      ...sample(),
      logs: [],
      top5: [],
      favorites: [],
      watchlist: [],
      lists: [],
    };
    const out = files(buildExportZip(empty, "2026-12-10"));
    expect(out["diary.csv"]?.trimEnd()).toBe(
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
    );
    expect(Object.keys(out).some((n) => n.startsWith("lists/"))).toBe(false);
  });
});

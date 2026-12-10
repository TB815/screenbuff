import { describe, expect, it } from "vitest";
import { ImportFileError, parseExport, type ImportBundle, type ImportItem } from "./index.ts";
import {
  letterboxdZip,
  readFixture,
  readFixtureFolder,
  readFixtureText,
  zipFiles,
} from "./test-helpers.ts";

type Log = Extract<ImportItem, { kind: "log" }>;

const enc = (text: string) => new TextEncoder().encode(text);
function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof ImportFileError ? e.code : `other:${String(e)}`;
  }
  return undefined;
}

function load(files?: Record<string, Uint8Array | string>): ImportBundle {
  return parseExport("letterboxd", "letterboxd.zip", files ? zipFiles(files) : letterboxdZip());
}
const logs = (b: ImportBundle) => b.items.filter((i): i is Log => i.kind === "log");
const logOf = (b: ImportBundle, name: string) => logs(b).filter((l) => l.title.name === name);

describe("letterboxd", () => {
  it("diary_entries_become_dated_logs", () => {
    const b = load();
    const [long] = logOf(b, "The Long Intermission");
    expect(long).toMatchObject({
      ref: "letterboxd:diary:https://boxd.it/d001",
      watchedOn: "2026-03-01",
      dated: true,
      rating: 4.5,
      rewatch: false,
      title: { media: "movie", name: "The Long Intermission", year: 2026 },
    });
    const [amelie] = logOf(b, "Amélie Rêve");
    expect(amelie).toMatchObject({ rewatch: true, rating: null, watchedOn: "2026-04-09" });
    expect(logOf(b, "1917")[0]).toMatchObject({ rating: 3, rewatch: false });
  });

  it("review_joins_its_diary_entry", () => {
    const b = load();
    const longs = logOf(b, "The Long Intermission");
    expect(longs).toHaveLength(1);
    expect(longs[0]?.review).toBe(
      'A quiet, "strange" film, and I loved it.\nSecond line of the review.',
    );
    expect(logOf(b, "Amélie Rêve")[0]?.review).toBeNull();
  });

  it("rating_only_and_watched_only", () => {
    const b = load();
    // rating-only film: undated, on the ratings.csv Date
    expect(logOf(b, "The Unmade Picture")).toEqual([
      expect.objectContaining({
        ref: "letterboxd:ratings:https://boxd.it/f004",
        dated: false,
        watchedOn: "2026-02-01",
        rating: 3.5,
      }),
    ]);
    // watched-only film: undated, no rating, on the watched.csv Date
    expect(logOf(b, "Quiet Harbor")[0]).toMatchObject({
      ref: "letterboxd:watched:https://boxd.it/f005",
      dated: false,
      watchedOn: "2026-02-20",
      rating: null,
    });
    // films with a diary entry get no extra undated log
    expect(logOf(b, "The Long Intermission")).toHaveLength(1);
    expect(logOf(b, "1917")).toHaveLength(1);
  });

  it("likes_mark_the_newest_log", () => {
    const b = load();
    expect(logOf(b, "The Long Intermission")[0]?.liked).toBe(true);
    expect(logOf(b, "Quiet Harbor")[0]?.liked).toBe(true);
    expect(logOf(b, "1917")[0]?.liked).toBe(false);
    // liked with no log at all: a new undated log
    expect(logOf(b, "Lantern Street")).toEqual([
      expect.objectContaining({ dated: false, liked: true, rating: null, watchedOn: "2026-06-02" }),
    ]);
  });

  it("likes go on the newest of several logs", () => {
    const diary = [
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
      "2026-01-02,Twice Seen,2020,https://boxd.it/a1,3,,,2026-01-01",
      "2026-02-02,Twice Seen,2020,https://boxd.it/a2,4,Yes,,2026-02-01",
    ].join("\n");
    const likes = [
      "Date,Name,Year,Letterboxd URI",
      "2026-02-03,Twice Seen,2020,https://boxd.it/x",
    ].join("\n");
    const b = load({ "diary.csv": diary, "likes/films.csv": likes });
    expect(logOf(b, "Twice Seen").map((l) => l.liked)).toEqual([false, true]);
  });

  it("blank URI falls back to name|year|date|n refs", () => {
    const diary = [
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
      "2026-01-02,Same Day,2020,,3,,,2026-01-01",
      "2026-01-02,Same Day,2020,,4,Yes,,2026-01-01",
      "2026-01-03,Other,,,,,,2026-01-03",
    ].join("\n");
    const reviews = [
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date",
      "2026-01-02,Same Day,2020,,3,,First viewing review,,2026-01-01",
      "2026-01-02,Same Day,2020,,4,Yes,Second viewing review,,2026-01-01",
    ].join("\n");
    const ratings = ["Date,Name,Year,Letterboxd URI,Rating", "2026-01-04,Rated Only,2021,,2"].join(
      "\n",
    );
    const b = load({ "diary.csv": diary, "reviews.csv": reviews, "ratings.csv": ratings });
    const same = logOf(b, "Same Day");
    expect(same.map((l) => l.ref)).toEqual([
      "letterboxd:diary:Same Day|2020|2026-01-01|1",
      "letterboxd:diary:Same Day|2020|2026-01-01|2",
    ]);
    expect(same.map((l) => l.review)).toEqual(["First viewing review", "Second viewing review"]);
    expect(logOf(b, "Other")[0]).toMatchObject({
      ref: "letterboxd:diary:Other||2026-01-03|1",
      title: { year: null },
    });
    expect(logOf(b, "Rated Only")[0]?.ref).toBe("letterboxd:ratings:Rated Only|2021");
  });

  it("watchlist, favorites and lists come across", () => {
    const b = load();
    expect(b.items.filter((i) => i.kind === "watchlist")).toEqual([
      {
        kind: "watchlist",
        ref: "letterboxd:watchlist:https://boxd.it/f006",
        title: { media: "movie", name: "Moonlit Reels", year: 2025 },
        addedOn: "2026-06-01",
      },
    ]);
    expect(
      b.items
        .filter((i) => i.kind === "favorite")
        .map((i) => [i.title.name, i.kind === "favorite" && i.position]),
    ).toEqual([
      ["The Long Intermission", 1],
      ["Amélie Rêve", 2],
      ["1917", 3],
    ]);
    expect(b.lists).toEqual([
      { key: "night-shift", name: "Night Shift Favorites", description: "Films for late nights" },
    ]);
    const entries = b.items.filter((i) => i.kind === "list_entry");
    expect(entries).toEqual([
      {
        kind: "list_entry",
        ref: "letterboxd:list:night-shift:1:https://boxd.it/f001",
        title: { media: "movie", name: "The Long Intermission", year: 2026 },
        listKey: "night-shift",
        position: 1,
        note: "Opening pick",
      },
      expect.objectContaining({ position: 2, note: null, listKey: "night-shift" }),
    ]);
  });

  it("a single profile.csv pick with only favorites it cannot name is refused", () => {
    // Nothing in it can be imported, so the person hears it now, not "Done! 0 added".
    const profile = 'Favorite Films\n"https://boxd.it/f001,https://boxd.it/f002"\n';
    expect(codeOf(() => parseExport("letterboxd", "profile.csv", enc(profile)))).toBe(
      "not_this_source",
    );
  });

  it("skips one unresolved favorite URI in a zip and keeps the rest in order", () => {
    const profile =
      'Favorite Films\n"https://boxd.it/f001,https://boxd.it/nope,https://boxd.it/f002"\n';
    const folder = readFixtureFolder("letterboxd");
    const b = load({ ...folder, "profile.csv": profile });
    const favs = b.items.filter((i) => i.kind === "favorite");
    expect(favs.map((f) => [f.title.name, f.kind === "favorite" && f.position])).toEqual([
      ["The Long Intermission", 1],
      ["Amélie Rêve", 2],
    ]);
    expect(b.skipped).toEqual([{ reason: "bad_row", count: 1 }]);
  });

  it("keeps at most five favorites", () => {
    const watched = ["Date,Name,Year,Letterboxd URI"];
    for (let i = 1; i <= 7; i++) watched.push(`2026-01-01,Film ${i},2020,https://boxd.it/g${i}`);
    const profile = [
      "Favorite Films",
      `"${[1, 2, 3, 4, 5, 6, 7].map((i) => `https://boxd.it/g${i}`).join(",")}"`,
    ].join("\n");
    const b = load({
      "diary.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n",
      "watched.csv": watched.join("\n"),
      "profile.csv": profile,
    });
    expect(b.items.filter((i) => i.kind === "favorite")).toHaveLength(5);
  });

  it("profile_personal_fields_are_ignored", () => {
    const text = JSON.stringify(load());
    for (const secret of [
      "pat.tester@example.com",
      "Pat",
      "Tester",
      "Springfield",
      "testuser",
      "Loves movies",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("finds files at any folder depth and ignores unknown ones", () => {
    const folder = readFixtureFolder("letterboxd");
    const nested: Record<string, Uint8Array | string> = {
      "readme.txt": "hi",
      "comments.csv": "Date,Comment\n",
    };
    for (const [k, v] of Object.entries(folder)) nested[`letterboxd-export-2026/${k}`] = v;
    expect(load(nested)).toEqual(load());
  });

  it("reads a single diary.csv", () => {
    const bytes = new TextEncoder().encode(
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-01-02,Solo,2020,https://boxd.it/s1,2,,,2026-01-01\n",
    );
    const b = parseExport("letterboxd", "diary.csv", bytes);
    expect(logs(b)).toHaveLength(1);
  });

  it("counts rows it cannot read as bad_row", () => {
    const diary = [
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
      "2026-01-02,,2020,https://boxd.it/a1,3,,,2026-01-01",
      "not-a-date,Dated Wrong,2020,https://boxd.it/a2,3,,,nope",
    ].join("\n");
    const b = load({
      "diary.csv": `${diary}\n2026-01-02,Fine,2020,https://boxd.it/a3,3,,,2026-01-01`,
    });
    expect(b.items).toHaveLength(1);
    expect(b.skipped).toEqual([{ reason: "bad_row", count: 2 }]);
    // A file where no row can be read is refused instead of starting an empty import.
    expect(codeOf(() => load({ "diary.csv": diary }))).toBe("not_this_source");
  });

  it("knows Letterboxd files by their columns, so renamed files still work", () => {
    const diary = readFixture("letterboxd", "diary.csv");
    const expected = logs(parseExport("letterboxd", "diary.csv", diary));
    expect(expected.length).toBeGreaterThan(0);
    expect(logs(parseExport("letterboxd", "diary (1).csv", diary))).toEqual(expected);
    expect(logs(load({ "export/my diary.csv": diary }))).toEqual(expected);
    // Watched and watchlist have the same columns; their names tell them apart.
    const w = "Date,Name,Year,Letterboxd URI\n2026-01-01,Only Wanted,2020,https://boxd.it/w1\n";
    expect(parseExport("letterboxd", "watchlist (2).csv", enc(w)).items).toEqual([
      expect.objectContaining({ kind: "watchlist" }),
    ]);
  });

  it("refuses another service's file that has a Letterboxd file name", () => {
    const imdb = readFixture("imdb-ratings.csv");
    expect(codeOf(() => parseExport("letterboxd", "ratings.csv", imdb))).toBe("not_this_source");
    expect(codeOf(() => load({ "ratings.csv": imdb }))).toBe("not_this_source");
  });

  it("ignores reviews other people wrote that the person liked", () => {
    const liked =
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n" +
      "2026-01-02,Somebody Else,2020,https://boxd.it/x1,1,,Not mine,,2026-01-01\n";
    const b = load({ ...readFixtureFolder("letterboxd"), "likes/reviews.csv": liked });
    expect(b).toEqual(load());
  });

  it("reads a list file that starts with a byte order mark", () => {
    const list = "﻿" + readFixtureText("letterboxd", "lists", "night-shift.csv");
    const b = parseExport("letterboxd", "night-shift.csv", enc(list));
    expect(b.lists).toEqual([expect.objectContaining({ name: "Night Shift Favorites" })]);
  });

  it("wrong_file", () => {
    const zip = zipFiles({ "watched.csv": "Date,Name,Year,Letterboxd URI\n" });
    expect(() => parseExport("letterboxd", "x.zip", zip)).toThrow(ImportFileError);
    try {
      parseExport("letterboxd", "x.zip", zip);
    } catch (e) {
      expect((e as ImportFileError).code).toBe("not_this_source");
    }
  });
});

import { strToU8, zipSync, type Zippable } from "fflate";
import Papa from "papaparse";
import type { ScreenbuffClient } from "./client";

// "Download all your data". The database hands over one JSON document (export_my_data); this file
// turns it into a zip a person can keep, or take to another service. The CSVs use Letterboxd's
// column names, so Letterboxd, and Screenbuff's own importer, can read them back. Nothing here
// uses Node-only code: it runs in the browser and in the phone app.

type Media = "movie" | "tv";

export type ExportLog = {
  kind: "movie" | "show" | "season";
  name: string;
  year: number | null;
  media: Media;
  tmdb_id: number;
  season_number: number | null;
  watched_through_season: number | null;
  rating: number | null;
  review: string | null;
  contains_spoilers: boolean;
  is_rewatch: boolean;
  liked: boolean;
  watched_on: string; // YYYY-MM-DD
  logged_at: string; // timestamp
  source: "app" | "import";
};

export type ExportListEntry = {
  position: number;
  name: string;
  year: number | null;
  media: Media;
  tmdb_id: number;
  note: string | null;
  added_at: string;
};

export type ExportData = {
  profile: {
    username: string | null;
    display_name: string | null;
    bio: string | null;
    is_private: boolean;
    joined: string;
  };
  logs: ExportLog[];
  top5: {
    name: string;
    year: number | null;
    tmdb_id: number;
    episodes: {
      rank: number;
      season: number;
      episode: number;
      episode_name: string | null;
      note: string | null;
    }[];
  }[];
  favorites: {
    media: Media;
    position: number;
    name: string;
    year: number | null;
    tmdb_id: number;
  }[];
  watchlist: {
    name: string;
    year: number | null;
    media: Media;
    tmdb_id: number;
    added_on: string;
  }[];
  lists: {
    name: string;
    description: string | null;
    is_ranked: boolean;
    is_collaborative: boolean;
    owner: string | null;
    is_mine: boolean;
    created_at: string;
    entries: ExportListEntry[];
  }[];
  comments: {
    body: string;
    created_at: string;
    on: "review" | "list";
    title: string | null;
    list: string | null;
    owner: string | null;
  }[];
  likes: {
    reviews: { title: string; year: number | null; owner: string; liked_at: string }[];
    lists: { list: string; owner: string; liked_at: string }[];
  };
  following: { username: string; status: "accepted" | "pending"; since: string }[];
  followers: { username: string; status: "accepted" | "pending"; since: string }[];
  streaming_services: string[];
  notification_settings: { kind: string; enabled: boolean }[];
};

export function exportFileName(today: string): string {
  return `screenbuff-export-${today}.zip`;
}

type Cell = string | number | null | undefined;

/** One CSV file: a header line, then a line per row. Quotes only where a cell needs them. */
function csv(columns: string[], rows: Cell[][]): string {
  return Papa.unparse(
    { fields: columns, data: rows.map((r) => r.map((c) => c ?? "")) },
    { newline: "\n" },
  );
}

const dateOf = (timestamp: string) => timestamp.slice(0, 10);
const yes = (flag: boolean) => (flag ? "Yes" : "");

/** Oldest first; for logs of one film on one day, the one with a review comes first. */
function byDiaryOrder(a: ExportLog, b: ExportLog): number {
  return (
    cmp(a.watched_on, b.watched_on) ||
    cmp(a.name, b.name) ||
    (a.year ?? 0) - (b.year ?? 0) ||
    Number(b.review !== null) - Number(a.review !== null) ||
    cmp(a.logged_at, b.logged_at)
  );
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const ENTRY_COLUMNS = [
  "Date",
  "Name",
  "Year",
  "Letterboxd URI",
  "Rating",
  "Rewatch",
  "Tags",
  "Watched Date",
];
const REVIEW_COLUMNS = [
  "Date",
  "Name",
  "Year",
  "Letterboxd URI",
  "Rating",
  "Review",
  "Rewatch",
  "Tags",
  "Watched Date",
];

function diaryRow(l: ExportLog): Cell[] {
  return [dateOf(l.logged_at), l.name, l.year, "", l.rating, yes(l.is_rewatch), "", l.watched_on];
}

function reviewRow(l: ExportLog): Cell[] {
  return [
    dateOf(l.logged_at),
    l.name,
    l.year,
    "",
    l.rating,
    l.review,
    yes(l.is_rewatch),
    "",
    l.watched_on,
  ];
}

/** A file-name-safe version of a list's name. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "list";
}

/** Letterboxd's list layout: a version line, the list's own row, then its numbered titles. */
function listCsv(list: ExportData["lists"][number]): string {
  const head = csv(
    ["Date", "Name", "Tags", "URL", "Description"],
    [[dateOf(list.created_at), list.name, "", "", list.description]],
  );
  const body = csv(
    ["Position", "Name", "Year", "URL", "Description"],
    list.entries.map((e) => [e.position, e.name, e.year, "", e.note]),
  );
  return `Letterboxd list export v7\n${head}\n\n${body}`;
}

function readme(data: ExportData, today: string): string {
  const who = data.profile.username ? `@${data.profile.username}` : "your account";
  return `Your Screenbuff data
====================

Exported on ${today} for ${who}.

This zip is a copy of what you have put into Screenbuff. It is yours to keep or to take anywhere.

What is inside
--------------
data.json          Everything, in one file. The most complete copy: it also holds your
                   favorites, comments, likes, follows, settings and spoiler flags.
diary.csv          Your movie logs, one line each (Letterboxd's diary format).
reviews.csv        The movie logs that have a written review.
ratings.csv        Your latest rating for each movie.
watched.csv        Every movie you have logged, once each.
watchlist.csv      Movies on your watchlist.
shows.csv          Your TV show and season logs.
watchlist-shows.csv  TV shows on your watchlist.
top5.csv           Your Top 5 episodes for each show.
lists/             One file per list, in Letterboxd's list format. Lists made by other
                   people hold only the titles you added.

Using it with Letterboxd
------------------------
diary.csv, reviews.csv, ratings.csv, watched.csv, watchlist.csv and the files in lists/ use Letterboxd's
column names. Zip them up (or pick them one at a time) in Letterboxd's importer and they will
load. Titles are matched by name and year, so the "Letterboxd URI" column is left empty.

Other people appear only as usernames. Your email address and sign-in details are never included.
`;
}

/** Builds the download. `today` is the day it is made (YYYY-MM-DD), used in the README and file dates. */
export function buildExportZip(data: ExportData, today: string): Uint8Array {
  const movies = data.logs.filter((l) => l.media === "movie").sort(byDiaryOrder);
  const shows = data.logs.filter((l) => l.media === "tv").sort(byDiaryOrder);

  // One rating per film: the newest log that has one.
  const latestRated = new Map<string, ExportLog>();
  for (const l of movies) {
    if (l.rating !== null) latestRated.set(`${l.name}|${l.year ?? ""}`, l);
  }

  // One line per distinct movie, dated by the last time it was watched (movies are sorted oldest first).
  const latestWatched = new Map<string, ExportLog>();
  for (const l of movies) latestWatched.set(`${l.name}|${l.year ?? ""}`, l);

  const watchlistRows = (media: Media) =>
    data.watchlist
      .filter((w) => w.media === media)
      .map((w): Cell[] => [w.added_on, w.name, w.year, ""]);

  const files: Record<string, string> = {
    "README.txt": readme(data, today),
    "data.json": JSON.stringify(data, null, 2),
    "diary.csv": csv(ENTRY_COLUMNS, movies.map(diaryRow)),
    "reviews.csv": csv(
      REVIEW_COLUMNS,
      movies.filter((l) => l.review !== null && l.review !== "").map(reviewRow),
    ),
    "ratings.csv": csv(
      ["Date", "Name", "Year", "Letterboxd URI", "Rating"],
      [...latestRated.values()].map((l) => [l.watched_on, l.name, l.year, "", l.rating]),
    ),
    "watched.csv": csv(
      ["Date", "Name", "Year", "Letterboxd URI"],
      [...latestWatched.values()].map((l) => [l.watched_on, l.name, l.year, ""]),
    ),
    "watchlist.csv": csv(["Date", "Name", "Year", "Letterboxd URI"], watchlistRows("movie")),
    "watchlist-shows.csv": csv(["Date", "Name", "Year", "Letterboxd URI"], watchlistRows("tv")),
    "shows.csv": csv(
      ["Date", "Name", "Year", "Season", "Rating", "Review", "Rewatch", "Watched Date"],
      shows.map((l) => [
        dateOf(l.logged_at),
        l.name,
        l.year,
        l.season_number,
        l.rating,
        l.review,
        yes(l.is_rewatch),
        l.watched_on,
      ]),
    ),
    "top5.csv": csv(
      ["Show", "Year", "Rank", "Season", "Episode", "Episode Name", "Note"],
      data.top5.flatMap((s) =>
        s.episodes.map((e): Cell[] => [
          s.name,
          s.year,
          e.rank,
          e.season,
          e.episode,
          e.episode_name,
          e.note,
        ]),
      ),
    ),
  };

  // One file per list. Two lists with the same name get different file names.
  const used = new Set<string>();
  for (const list of data.lists) {
    let slug = slugify(list.name);
    if (!list.is_mine) slug = `${slug}-by-${slugify(list.owner ?? "someone")}`;
    let name = slug;
    for (let n = 2; used.has(name); n += 1) name = `${slug}-${n}`;
    used.add(name);
    files[`lists/${name}.csv`] = listCsv(list);
  }

  const mtime = new Date(`${today}T00:00:00Z`);
  const zippable: Zippable = {};
  // CSVs start with a byte order mark, so Excel reads them as UTF-8 and accents (Amélie) show right.
  for (const [path, text] of Object.entries(files)) {
    zippable[path] = strToU8(path.endsWith(".csv") ? `\uFEFF${text}` : text);
  }
  return zipSync(zippable, { mtime: Number.isNaN(mtime.getTime()) ? new Date() : mtime });
}

/** Asks the database for the signed-in person's data and returns the zip, ready to save. */
export async function getMyExport(client: ScreenbuffClient): Promise<Uint8Array> {
  const { data, error } = await client.rpc("export_my_data");
  if (error) throw error;
  const today = new Date().toISOString().slice(0, 10);
  return buildExportZip(data as unknown as ExportData, today);
}

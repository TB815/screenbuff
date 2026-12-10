import { cell, parseCsv, stripBom, type CsvRow } from "./csv.ts";
import {
  ImportFileError,
  SkipCounter,
  isoDate,
  toYear,
  type ImportBundle,
  type ImportItem,
  type ImportList,
  type TextFiles,
  type TitleRef,
} from "./types.ts";

type Log = Extract<ImportItem, { kind: "log" }>;

const MAX_FAVORITES = 5;

type Role =
  "diary" | "reviews" | "ratings" | "watched" | "watchlist" | "likes" | "profile" | "list";

/** The header row's column names. */
function headerOf(text: string): Set<string> {
  const first = stripBom(text).split(/\r?\n/, 1)[0] ?? "";
  return new Set(parseCsv(first).headers);
}

/** File name without folders or ".csv", lowercased, with a copy suffix like " (1)" removed. */
function baseName(path: string): string {
  const base = path.toLowerCase().split("/").pop() ?? "";
  return base
    .replace(/\.csv$/, "")
    .replace(/\s*\(\d+\)$/, "")
    .trim();
}

const NAMED: Partial<Record<string, Role>> = {
  diary: "diary",
  reviews: "reviews",
  ratings: "ratings",
  watched: "watched",
  watchlist: "watchlist",
};

/**
 * Which Letterboxd file this is, told by its columns, so a renamed "diary (1).csv" still works and
 * another service's "ratings.csv" does not. Entries need `Name` plus `Date` or `Letterboxd URI`;
 * lists need the `Position,Name,Year,URL` table. The name only breaks ties (watched vs watchlist).
 * `deleted/` and `orphaned/`, and everything in `likes/` but films (other people's lists and
 * reviews you liked), are ignored.
 */
function roleOf(path: string, text: string): Role | null {
  const lower = path.toLowerCase();
  if (!lower.endsWith(".csv") || /(^|\/)(deleted|orphaned)\//.test(lower)) return null;
  const h = headerOf(text);
  const entry = h.has("Name") && (h.has("Date") || h.has("Letterboxd URI"));
  const name = baseName(lower);
  if (/(^|\/)likes\//.test(lower)) return name === "films" && entry ? "likes" : null;
  if (/^Position,Name,Year,URL/m.test(stripBom(text))) return "list";
  if (h.has("Favorite Films")) return "profile";
  // Screenbuff's own export also has shows.csv (with a Season column): Letterboxd files never do.
  if (!entry || h.has("Season")) return null;
  if (h.has("Review")) return "reviews";
  if (h.has("Watched Date")) return "diary";
  if (h.has("Rating")) return "ratings";
  return NAMED[name] ?? null;
}

type Found = { path: string; text: string };

/** The export's files by role; a file whose name matches its role comes first. */
function classify(files: TextFiles): Map<Role, Found[]> {
  const byRole = new Map<Role, Found[]>();
  for (const [path, text] of Object.entries(files)) {
    const role = roleOf(path, text);
    if (!role) continue;
    const found = byRole.get(role) ?? [];
    const name = baseName(path);
    if (name === role || (role === "likes" && name === "films")) found.unshift({ path, text });
    else found.push({ path, text });
    byRole.set(role, found);
  }
  return byRole;
}

function titleOf(row: CsvRow): TitleRef | null {
  const name = cell(row, "Name");
  if (!name) return null;
  return { media: "movie", name, year: toYear(row["Year"]) };
}

const filmKey = (t: TitleRef) => `${t.name}|${t.year ?? ""}`;

/** Letterboxd film or entry URI, or `name|year` when the export left it blank. */
const filmId = (row: CsvRow, t: TitleRef) => cell(row, "Letterboxd URI") || filmKey(t);

function parseRating(value: string): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0.5 && n <= 5 ? n : null;
}

/** Lists start with a version line and a one-row header block before the `Position,Name,Year,URL` table. */
function parseListFile(key: string, raw: string): { list: ImportList; rows: CsvRow[] } | null {
  const text = stripBom(raw);
  const at = text.search(/^Position,Name,Year,URL/m);
  if (at < 0) return null;
  const meta = text.slice(0, at).replace(/^Letterboxd list export[^\r\n]*\r?\n/i, "");
  const header = parseCsv(meta).rows[0] ?? {};
  return {
    list: {
      key,
      name: cell(header, "Name") || key,
      description: cell(header, "Description") || null,
    },
    rows: parseCsv(text.slice(at)).rows,
  };
}

/**
 * `fromZip`: a whole export must contain a diary or ratings file. A single file the user picked
 * only has to be one of Letterboxd's files (for example just watchlist.csv), by its columns.
 */
export function parseLetterboxd(files: TextFiles, fromZip = true): ImportBundle {
  const roles = classify(files);
  const findOne = (role: Role) => roles.get(role)?.[0]?.text;
  const diaryText = findOne("diary");
  const ratingsText = findOne("ratings");
  if (fromZip ? diaryText === undefined && ratingsText === undefined : roles.size === 0) {
    throw new ImportFileError("not_this_source", "This is not a Letterboxd export");
  }

  const skipped = new SkipCounter();
  const logs: Log[] = [];
  const logsByRef = new Map<string, Log>();
  const filmsWithLog = new Set<string>();
  const known = new Map<string, TitleRef>(); // film URI -> title, for favorites
  const watchedOrRated = new Map<string, Log>(); // film key -> log, to avoid double logs

  const addLog = (log: Log) => {
    logs.push(log);
    logsByRef.set(log.ref, log);
    filmsWithLog.add(filmKey(log.title));
  };
  const remember = (row: CsvRow, t: TitleRef) => {
    const uri = cell(row, "Letterboxd URI");
    if (uri) known.set(uri, t);
  };

  // Diary and reviews share entry keys: the entry URI, or name|year|date|n when it is blank.
  const entryKeyer = () => {
    const counts = new Map<string, number>();
    return (title: TitleRef, row: CsvRow, watchedOn: string) => {
      const uri = cell(row, "Letterboxd URI");
      if (uri) return uri;
      const base = `${title.name}|${title.year ?? ""}|${watchedOn}`;
      const n = (counts.get(base) ?? 0) + 1;
      counts.set(base, n);
      return `${base}|${n}`;
    };
  };

  const logFromEntry = (
    row: CsvRow,
    key: (t: TitleRef, r: CsvRow, d: string) => string,
  ): Log | null => {
    const title = titleOf(row);
    const watched = isoDate(row["Watched Date"]);
    const watchedOn = watched ?? isoDate(row["Date"]);
    if (!title || !watchedOn) {
      skipped.add("bad_row");
      return null;
    }
    return {
      kind: "log",
      ref: `letterboxd:diary:${key(title, row, watchedOn)}`,
      title,
      watchedOn,
      dated: watched !== null,
      rating: parseRating(cell(row, "Rating")),
      review: null,
      rewatch: cell(row, "Rewatch").toLowerCase() === "yes",
      liked: false,
    };
  };

  if (diaryText !== undefined) {
    const key = entryKeyer();
    for (const row of parseCsv(diaryText).rows) {
      const log = logFromEntry(row, key);
      if (log) addLog(log);
    }
  }

  const reviewsText = findOne("reviews");
  if (reviewsText !== undefined) {
    const key = entryKeyer();
    for (const row of parseCsv(reviewsText).rows) {
      const log = logFromEntry(row, key);
      if (!log) continue;
      const review = cell(row, "Review").replace(/\r\n?/g, "\n");
      const existing = logsByRef.get(log.ref);
      if (existing) {
        if (review) existing.review = review;
      } else {
        log.review = review || null;
        addLog(log);
      }
    }
  }

  // Films that were only rated, or only marked watched: undated logs on the file's own Date.
  const undated = (
    prefix: string,
    row: CsvRow,
    title: TitleRef,
    rating: number | null,
  ): Log | null => {
    const watchedOn = isoDate(row["Date"]);
    if (!watchedOn) {
      skipped.add("bad_row");
      return null;
    }
    return {
      kind: "log",
      ref: `letterboxd:${prefix}:${filmId(row, title)}`,
      title,
      watchedOn,
      dated: false,
      rating,
      review: null,
      rewatch: false,
      liked: false,
    };
  };

  const diaryFilms = new Set(filmsWithLog);
  const addUndated = (prefix: string, text: string | undefined, withRating: boolean) => {
    if (text === undefined) return;
    for (const row of parseCsv(text).rows) {
      const title = titleOf(row);
      if (!title) {
        skipped.add("bad_row");
        continue;
      }
      remember(row, title);
      const k = filmKey(title);
      if (diaryFilms.has(k) || watchedOrRated.has(k)) continue;
      const log = undated(prefix, row, title, withRating ? parseRating(cell(row, "Rating")) : null);
      if (!log) continue;
      watchedOrRated.set(k, log);
      addLog(log);
    }
  };
  addUndated("ratings", ratingsText, true);
  addUndated("watched", findOne("watched"), false);

  // Likes go on the film's newest log, or become a new undated log.
  const likesText = findOne("likes");
  if (likesText !== undefined) {
    for (const row of parseCsv(likesText).rows) {
      const title = titleOf(row);
      if (!title) {
        skipped.add("bad_row");
        continue;
      }
      remember(row, title);
      const k = filmKey(title);
      let newest: Log | undefined;
      for (const log of logs) {
        if (filmKey(log.title) === k && (!newest || log.watchedOn >= newest.watchedOn))
          newest = log;
      }
      if (newest) newest.liked = true;
      else {
        const log = undated("likes", row, title, null);
        if (log) {
          log.liked = true;
          addLog(log);
        }
      }
    }
  }

  const items: ImportItem[] = [...logs];

  const watchlistText = findOne("watchlist");
  if (watchlistText !== undefined) {
    for (const row of parseCsv(watchlistText).rows) {
      const title = titleOf(row);
      const addedOn = isoDate(row["Date"]);
      if (!title || !addedOn) {
        skipped.add("bad_row");
        continue;
      }
      remember(row, title);
      items.push({
        kind: "watchlist",
        ref: `letterboxd:watchlist:${filmId(row, title)}`,
        title,
        addedOn,
      });
    }
  }

  // Favorites: comma-separated film URIs (or names) in profile.csv. Nothing else in that file is read.
  const profileText = findOne("profile");
  if (profileText !== undefined) {
    const favorites = cell(parseCsv(profileText).rows[0] ?? {}, "Favorite Films");
    const tokens = favorites
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, MAX_FAVORITES);
    let position = 0;
    for (const token of tokens) {
      let title = known.get(token);
      if (!title) {
        // An unresolved URI has no name to match on; only a plain token can be read as a name.
        if (/^https?:\/\//i.test(token)) {
          skipped.add("bad_row");
          continue;
        }
        title = { media: "movie", name: token, year: null };
      }
      position += 1;
      items.push({ kind: "favorite", ref: `letterboxd:profile:${token}`, title, position });
    }
  }

  const lists: ImportList[] = [];
  for (const { path, text } of roles.get("list") ?? []) {
    const key = (path.toLowerCase().split("/").pop() ?? "").replace(/\.csv$/, "");
    const parsed = parseListFile(key, text);
    if (!parsed) continue;
    lists.push(parsed.list);
    parsed.rows.forEach((row, i) => {
      const title = titleOf(row);
      if (!title) {
        skipped.add("bad_row");
        return;
      }
      const position = Number.parseInt(cell(row, "Position"), 10) || i + 1;
      items.push({
        kind: "list_entry",
        ref: `letterboxd:list:${key}:${position}:${cell(row, "URL") || filmKey(title)}`,
        title,
        listKey: key,
        position,
        note: cell(row, "Description") || null,
      });
    });
  }

  return { source: "letterboxd", items, lists, skipped: skipped.toArray() };
}

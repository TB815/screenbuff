import { cell, parseCsv, type CsvRow } from "./csv.ts";
import {
  ImportFileError,
  SkipCounter,
  isoDate,
  toYear,
  type ImportBundle,
  type ImportItem,
  type TextFiles,
  type TitleRef,
} from "./types.ts";

const MOVIE_TYPES = new Set(["movie", "tvmovie", "tvspecial", "short", "tvshort", "video"]);
const TV_TYPES = new Set(["tvseries", "tvminiseries"]);

type Classified = { title: TitleRef } | { skip: "episode_rating" | "unsupported_type" | "bad_row" };

function classify(row: CsvRow): Classified {
  const id = cell(row, "Const");
  const name = cell(row, "Title");
  if (!/^tt\d+$/.test(id) || !name) return { skip: "bad_row" };
  const type = cell(row, "Title Type").toLowerCase();
  if (type === "tvepisode") return { skip: "episode_rating" };
  const media = TV_TYPES.has(type) ? "tv" : MOVIE_TYPES.has(type) ? "movie" : null;
  if (!media) return { skip: "unsupported_type" };
  return { title: { media, imdbId: id, name, year: toYear(row["Year"]) } };
}

/** Reads IMDb's ratings and watchlist CSVs (recognised by their headers). */
export function parseImdb(files: TextFiles): ImportBundle {
  const skipped = new SkipCounter();
  const items: ImportItem[] = [];
  let recognised = false;

  for (const text of Object.values(files)) {
    const { headers, rows } = parseCsv(text);
    const isRatings = headers.includes("Your Rating") && headers.includes("Const");
    const isWatchlist = !isRatings && headers.includes("Created") && headers.includes("Const");
    if (!isRatings && !isWatchlist) continue;
    recognised = true;

    for (const row of rows) {
      const c = classify(row);
      if ("skip" in c) {
        skipped.add(c.skip);
        continue;
      }
      if (isRatings) {
        const stars = Number(cell(row, "Your Rating"));
        const watchedOn = isoDate(row["Date Rated"]);
        if (!Number.isInteger(stars) || stars < 1 || stars > 10 || !watchedOn) {
          skipped.add("bad_row");
          continue;
        }
        items.push({
          kind: "log",
          ref: `imdb:rating:${c.title.imdbId}`,
          title: c.title,
          watchedOn,
          dated: false,
          rating: stars / 2,
          review: null,
          rewatch: false,
          liked: false,
        });
      } else {
        const addedOn = isoDate(row["Created"]);
        if (!addedOn) {
          skipped.add("bad_row");
          continue;
        }
        items.push({
          kind: "watchlist",
          ref: `imdb:watchlist:${c.title.imdbId}`,
          title: c.title,
          addedOn,
        });
      }
    }
  }

  if (!recognised)
    throw new ImportFileError("not_this_source", "No IMDb ratings or watchlist CSV found");
  return { source: "imdb", items, lists: [], skipped: skipped.toArray() };
}

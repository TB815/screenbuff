import {
  ImportFileError,
  SkipCounter,
  type ImportBundle,
  type ImportItem,
  type TextFiles,
  type TitleRef,
} from "./types.ts";

// Trakt's export file names and shapes are not documented as a stable format, so this reads the
// Trakt API JSON shapes and recognises each file by what is inside it, not by its name.
type Kind =
  | "watched-movies"
  | "watched-shows"
  | "ratings-movies"
  | "ratings-shows"
  | "watchlist-movies"
  | "watchlist-shows";

type Json = Record<string, unknown>;
type Log = Extract<ImportItem, { kind: "log" }>;

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function classifyFile(data: unknown): { kind: Kind; entries: Json[] } | null {
  if (!Array.isArray(data)) return null;
  const entries = data.filter(isObj);
  const first = entries[0];
  if (!first) return null; // empty file: nothing to read, nothing to recognise it by
  const subject = isObj(first["movie"]) ? "movies" : isObj(first["show"]) ? "shows" : null;
  if (!subject) return null;
  const family =
    "seasons" in first || "plays" in first
      ? "watched"
      : "rated_at" in first
        ? "ratings"
        : "listed_at" in first
          ? "watchlist"
          : null;
  return family ? { kind: `${family}-${subject}` as Kind, entries } : null;
}

/**
 * The calendar day of a Trakt timestamp where the person is. Trakt stores UTC, and a US evening
 * is already the next day in UTC, so "2026-03-02T02:00Z" is 1 March in New York. This runs on the
 * person's own device, whose time zone is theirs.
 */
function localDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = new Date(value);
  if (Number.isNaN(t.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

type Subject = { id: string; title: TitleRef };

function subjectOf(entry: Json, media: "movie" | "tv"): Subject | null {
  const node = entry[media === "movie" ? "movie" : "show"];
  if (!isObj(node) || typeof node["title"] !== "string" || !node["title"]) return null;
  const ids = isObj(node["ids"]) ? node["ids"] : {};
  const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : undefined);
  const trakt = num(ids["trakt"]);
  const tmdbId = num(ids["tmdb"]);
  const imdbId = typeof ids["imdb"] === "string" && ids["imdb"] ? ids["imdb"] : undefined;
  const id = trakt ?? tmdbId ?? imdbId;
  if (id === undefined) return null;
  const year = num(node["year"]);
  const title: TitleRef = { media, name: node["title"], year: year ?? null };
  if (tmdbId !== undefined) title.tmdbId = tmdbId;
  if (imdbId !== undefined) title.imdbId = imdbId;
  return { id: String(id), title };
}

export function parseTrakt(files: TextFiles): ImportBundle {
  const found = new Map<Kind, Json[]>();
  for (const text of Object.values(files)) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      continue; // unknown or broken file in a zip: ignore
    }
    const c = classifyFile(data);
    if (c) found.set(c.kind, [...(found.get(c.kind) ?? []), ...c.entries]);
  }
  if (found.size === 0) throw new ImportFileError("not_this_source", "No Trakt export files found");

  const skipped = new SkipCounter();
  const items: ImportItem[] = [];

  // Ratings by Trakt id (halved from 1-10 to half-stars).
  const rated = new Map<string, { rating: number; on: string }>();
  const known = new Map<string, Subject>();
  const ratingSkips = (entry: Json) =>
    entry["type"] === "episode" || entry["type"] === "season" ? "episode_rating" : "bad_row";
  const ratingsFor = (kind: "ratings-movies" | "ratings-shows") => {
    const media = kind === "ratings-movies" ? "movie" : "tv";
    for (const entry of found.get(kind) ?? []) {
      const s = subjectOf(entry, media);
      const stars = entry["rating"];
      const on = localDate(entry["rated_at"]);
      const isSub = entry["type"] === "episode" || entry["type"] === "season";
      if (isSub || !s || typeof stars !== "number" || stars < 1 || stars > 10 || !on) {
        skipped.add(ratingSkips(entry));
        continue;
      }
      rated.set(`${media}:${s.id}`, { rating: stars / 2, on });
      known.set(`${media}:${s.id}`, s);
    }
  };
  ratingsFor("ratings-movies");
  ratingsFor("ratings-shows");

  const used = new Set<string>();
  const watched = (kind: "watched-movies" | "watched-shows") => {
    const media = kind === "watched-movies" ? "movie" : "tv";
    for (const entry of found.get(kind) ?? []) {
      const s = subjectOf(entry, media);
      const watchedOn = localDate(entry["last_watched_at"]);
      if (!s || !watchedOn) {
        skipped.add("bad_row");
        continue;
      }
      const key = `${media}:${s.id}`;
      const r = rated.get(key);
      if (r) used.add(key);
      const log: Log = {
        kind: "log",
        ref: `trakt:${kind}:${s.id}`,
        title: s.title,
        watchedOn,
        dated: true,
        rating: r?.rating ?? null,
        review: null,
        rewatch: false,
        liked: false,
      };
      items.push(log);

      if (media === "tv" && Array.isArray(entry["seasons"])) {
        const episodes: { season: number; episode: number; watchedOn: string }[] = [];
        for (const season of entry["seasons"]) {
          if (
            !isObj(season) ||
            typeof season["number"] !== "number" ||
            !Array.isArray(season["episodes"])
          )
            continue;
          for (const ep of season["episodes"]) {
            if (!isObj(ep) || typeof ep["number"] !== "number") continue;
            episodes.push({
              season: season["number"],
              episode: ep["number"],
              watchedOn: localDate(ep["last_watched_at"]) ?? watchedOn,
            });
          }
        }
        if (episodes.length > 0) {
          items.push({ kind: "episodes", ref: `trakt:episodes:${s.id}`, title: s.title, episodes });
        }
      }
    }
  };
  watched("watched-movies");
  watched("watched-shows");

  // Ratings for titles that are not in the watched files: undated logs on the rating date.
  for (const [key, r] of rated) {
    if (used.has(key)) continue;
    const s = known.get(key);
    if (!s) continue;
    const kind = s.title.media === "movie" ? "ratings-movies" : "ratings-shows";
    items.push({
      kind: "log",
      ref: `trakt:${kind}:${s.id}`,
      title: s.title,
      watchedOn: r.on,
      dated: false,
      rating: r.rating,
      review: null,
      rewatch: false,
      liked: false,
    });
  }

  const watchlist = (kind: "watchlist-movies" | "watchlist-shows") => {
    const media = kind === "watchlist-movies" ? "movie" : "tv";
    for (const entry of found.get(kind) ?? []) {
      const s = subjectOf(entry, media);
      const addedOn = localDate(entry["listed_at"]);
      if (!s || !addedOn) {
        skipped.add("bad_row");
        continue;
      }
      items.push({ kind: "watchlist", ref: `trakt:${kind}:${s.id}`, title: s.title, addedOn });
    }
  };
  watchlist("watchlist-movies");
  watchlist("watchlist-shows");

  return { source: "trakt", items, lists: [], skipped: skipped.toArray() };
}

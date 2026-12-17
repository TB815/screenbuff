import { slugify } from "./slug.ts";
import type {
  Availability,
  AvailabilityRow,
  CatalogBundle,
  CatalogStub,
  CreditRow,
  EpisodeRow,
  FilmographyCreditRow,
  MediaType,
  PersonDetail,
  PersonRow,
  ProviderRow,
  SeasonRow,
  TitleExtras,
  TitleRow,
} from "./types.ts";

// TMDB responses are untyped JSON. The helpers below read defensively and turn
// anything missing or empty into null, so every row is complete.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

const MAX_CAST = 30;
const SEASONS_PER_REQUEST = 20;
const WANTED_CREW_JOBS = new Set([
  "Director",
  "Screenplay",
  "Writer",
  "Story",
  "Novel",
  "Director of Photography",
  "Original Music Composer",
  "Editor",
]);

function str(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function arr(v: unknown): Json[] {
  return Array.isArray(v) ? v : [];
}

function personRow(p: Json): PersonRow | null {
  const id = num(p?.id);
  const name = str(p?.name);
  if (id === null || name === null || p.adult === true) return null;
  return {
    tmdb_id: id,
    name,
    slug: slugify(name),
    profile_path: str(p.profile_path),
    known_for_department: str(p.known_for_department),
    popularity: num(p.popularity) ?? 0,
  };
}

/** Collects people (deduplicated) and credits (deduplicated, in order) for a bundle. */
class CreditCollector {
  people = new Map<number, PersonRow>();
  credits: CreditRow[] = [];
  private seen = new Set<string>();

  add(p: Json, kind: "cast" | "crew", role: string, department: string | null, sortOrder: number | null) {
    const row = personRow(p);
    if (!row) return;
    const key = `${row.tmdb_id}|${kind}|${role}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (!this.people.has(row.tmdb_id)) this.people.set(row.tmdb_id, row);
    this.credits.push({ person_tmdb_id: row.tmdb_id, kind, role, department, sort_order: sortOrder });
  }
}

function genreNames(json: Json): string[] {
  return arr(json.genres)
    .map((g) => str(g?.name))
    .filter((n): n is string => n !== null);
}

function trailerKey(json: Json): string | null {
  const trailers = arr(json.videos?.results).filter(
    (v) => v?.site === "YouTube" && v?.type === "Trailer" && str(v.key) !== null,
  );
  const pick = trailers.find((v) => v.official === true) ?? trailers[0];
  return pick ? (pick.key as string) : null;
}

function movieCertification(json: Json): string | null {
  const us = arr(json.release_dates?.results).find((r) => r?.iso_3166_1 === "US");
  for (const d of arr(us?.release_dates)) {
    const c = str(typeof d?.certification === "string" ? d.certification.trim() : null);
    if (c) return c;
  }
  return null;
}

function showCertification(json: Json): string | null {
  const us = arr(json.content_ratings?.results).find((r) => r?.iso_3166_1 === "US");
  return str(us?.rating);
}

export function mapMovie(json: Json): CatalogBundle {
  const name = str(json.title) ?? str(json.original_title) ?? "Untitled";
  const title: TitleRow = {
    media_type: "movie",
    tmdb_id: json.id,
    adult: json.adult === true,
    name,
    slug: slugify(name),
    original_name: str(json.original_title),
    overview: str(json.overview),
    tagline: str(json.tagline),
    release_date: str(json.release_date),
    last_air_date: null,
    status: str(json.status),
    runtime_minutes: num(json.runtime) || null,
    genres: genreNames(json),
    poster_path: str(json.poster_path),
    backdrop_path: str(json.backdrop_path),
    trailer_youtube_key: trailerKey(json),
    original_language: str(json.original_language),
    certification: movieCertification(json),
    popularity: num(json.popularity) ?? 0,
    number_of_seasons: null,
    budget: num(json.budget) || null,
    revenue: num(json.revenue) || null,
  };

  const collector = new CreditCollector();
  const cast = arr(json.credits?.cast)
    .filter((c) => num(c?.order) !== null)
    .sort((a, b) => a.order - b.order)
    .slice(0, MAX_CAST);
  for (const c of cast) collector.add(c, "cast", str(c.character) ?? "", "Acting", c.order);
  let crewIndex = 0;
  for (const c of arr(json.credits?.crew)) {
    if (!WANTED_CREW_JOBS.has(c?.job)) continue;
    collector.add(c, "crew", c.job, str(c.department), crewIndex++);
  }

  return {
    title,
    seasons: [],
    episodes: [],
    people: [...collector.people.values()],
    credits: collector.credits,
    availability: hasWatchProviders(json) ? availabilityRows(mapAvailability(json)) : null,
  };
}

function seasonRow(s: Json): SeasonRow {
  return {
    season_number: s.season_number,
    name: str(s.name),
    overview: str(s.overview),
    air_date: str(s.air_date),
    poster_path: str(s.poster_path),
    episode_count: num(s.episode_count),
  };
}

/** Season 0 ("Specials") is kept but sorted after the regular seasons. */
function seasonOrder(n: number): number {
  return n === 0 ? Number.MAX_SAFE_INTEGER : n;
}

/**
 * `seasons` are the fetched season objects (each with its `episodes`). Every season of the show is
 * returned in `seasons` and every fetched episode in `episodes`, so the database can tell which
 * episodes TMDB no longer lists.
 */
export function mapShow(json: Json, seasons: Json[]): CatalogBundle {
  const name = str(json.name) ?? str(json.original_name) ?? "Untitled";
  const title: TitleRow = {
    media_type: "tv",
    tmdb_id: json.id,
    adult: json.adult === true,
    name,
    slug: slugify(name),
    original_name: str(json.original_name),
    overview: str(json.overview),
    tagline: str(json.tagline),
    release_date: str(json.first_air_date),
    last_air_date: str(json.last_air_date),
    status: str(json.status),
    runtime_minutes: num(arr(json.episode_run_time)[0]) || null,
    genres: genreNames(json),
    poster_path: str(json.poster_path),
    backdrop_path: str(json.backdrop_path),
    trailer_youtube_key: trailerKey(json),
    original_language: str(json.original_language),
    certification: showCertification(json),
    popularity: num(json.popularity) ?? 0,
    number_of_seasons: num(json.number_of_seasons),
    budget: null,
    revenue: null,
  };

  // Season rows: the show's own season list, plus any fetched season it lacks. Fetched detail
  // (which has no episode_count) fills in blanks but never replaces the list's episode_count.
  const bySeason = new Map<number, SeasonRow>();
  for (const s of arr(json.seasons)) {
    if (num(s?.season_number) !== null) bySeason.set(s.season_number, seasonRow(s));
  }
  const episodes: EpisodeRow[] = [];
  for (const s of seasons) {
    if (num(s?.season_number) === null) continue;
    const detail = seasonRow(s);
    const listed = bySeason.get(s.season_number);
    if (listed) {
      bySeason.set(s.season_number, {
        ...listed,
        name: listed.name ?? detail.name,
        overview: listed.overview ?? detail.overview,
        air_date: listed.air_date ?? detail.air_date,
        poster_path: listed.poster_path ?? detail.poster_path,
        episode_count: listed.episode_count ?? arr(s.episodes).length,
      });
    } else {
      bySeason.set(s.season_number, { ...detail, episode_count: detail.episode_count ?? arr(s.episodes).length });
    }
    for (const e of arr(s.episodes)) {
      if (num(e?.id) === null) continue;
      episodes.push({
        tmdb_id: e.id,
        season_number: num(e.season_number) ?? s.season_number,
        episode_number: e.episode_number,
        name: str(e.name),
        overview: str(e.overview),
        air_date: str(e.air_date),
        runtime_minutes: num(e.runtime) || null,
        still_path: str(e.still_path),
      });
    }
  }
  const seasonRows = [...bySeason.values()].sort((a, b) => seasonOrder(a.season_number) - seasonOrder(b.season_number));
  episodes.sort(
    (a, b) => seasonOrder(a.season_number) - seasonOrder(b.season_number) || a.episode_number - b.episode_number,
  );

  const collector = new CreditCollector();
  const cast = arr(json.aggregate_credits?.cast)
    .filter((c) => num(c?.order) !== null)
    .sort((a, b) => a.order - b.order)
    .slice(0, MAX_CAST);
  for (const c of cast) collector.add(c, "cast", str(arr(c.roles)[0]?.character) ?? "", "Acting", c.order);
  let crewIndex = 0;
  for (const c of arr(json.created_by)) collector.add(c, "crew", "Creator", "Production", crewIndex++);

  return {
    title,
    seasons: seasonRows,
    episodes,
    people: [...collector.people.values()],
    credits: collector.credits,
    availability: hasWatchProviders(json) ? availabilityRows(mapAvailability(json)) : null,
  };
}

/** Groups season numbers into `append_to_response` values ("season/1"), at most 20 per request. */
export function planSeasonRequests(seasonNumbers: number[]): string[][] {
  const groups: string[][] = [];
  for (let i = 0; i < seasonNumbers.length; i += SEASONS_PER_REQUEST) {
    groups.push(seasonNumbers.slice(i, i + SEASONS_PER_REQUEST).map((n) => `season/${n}`));
  }
  return groups;
}

function stubFrom(item: Json, mediaHint?: MediaType): CatalogStub | null {
  if (!item || item.adult === true) return null;
  const id = num(item.id);
  if (id === null) return null;
  const type = item.media_type ?? mediaHint;
  if (type === "person") {
    const name = str(item.name);
    if (!name) return null;
    return {
      kind: "person",
      tmdb_id: id,
      name,
      poster_path: str(item.profile_path),
      release_date: null,
      popularity: num(item.popularity) ?? 0,
    };
  }
  if (type !== "movie" && type !== "tv") return null;
  const name = type === "movie" ? str(item.title) : str(item.name);
  if (!name) return null;
  return {
    kind: "title",
    media_type: type,
    tmdb_id: id,
    name,
    poster_path: str(item.poster_path),
    release_date: str(type === "movie" ? item.release_date : item.first_air_date),
    popularity: num(item.popularity) ?? 0,
  };
}

export function mapSearchResults(json: Json): CatalogStub[] {
  return arr(json.results)
    .map((r) => stubFrom(r))
    .filter((s): s is CatalogStub => s !== null);
}

/** `media` is the type to assume for list endpoints (e.g. /movie/popular) whose items have no media_type. */
export function mapListResults(json: Json, media?: MediaType): CatalogStub[] {
  return arr(json.results)
    .map((r) => stubFrom(r, media))
    .filter((s): s is CatalogStub => s !== null);
}

export function mapPersonCredits(json: Json): {
  person: PersonDetail;
  stubs: CatalogStub[];
  credits: FilmographyCreditRow[];
} {
  const base = personRow({ ...json, adult: false });
  if (!base) throw new Error("mapPersonCredits: person has no id or name");
  const person: PersonDetail = {
    ...base,
    // personRow drops adult people, so it is called with adult: false and the real flag is kept here.
    adult: json.adult === true,
    biography: str(json.biography),
    birthday: str(json.birthday),
    deathday: str(json.deathday),
  };

  const stubs = new Map<string, CatalogStub>();
  const credits: FilmographyCreditRow[] = [];
  const seen = new Set<string>();
  const handle = (item: Json, kind: "cast" | "crew", order: number) => {
    const stub = stubFrom(item);
    if (!stub || stub.kind !== "title" || !stub.media_type) return;
    const key = `${stub.media_type}:${stub.tmdb_id}`;
    if (!stubs.has(key)) stubs.set(key, stub);
    const role = str(kind === "cast" ? item.character : item.job) ?? "";
    const creditKey = `${key}|${kind}|${role}`;
    if (seen.has(creditKey)) return;
    seen.add(creditKey);
    credits.push({
      person_tmdb_id: person.tmdb_id,
      kind,
      role,
      department: kind === "cast" ? "Acting" : str(item.department),
      sort_order: kind === "cast" ? (num(item.order) ?? order) : order,
      media_type: stub.media_type,
      title_tmdb_id: stub.tmdb_id,
    });
  };
  arr(json.combined_credits?.cast).forEach((c, i) => handle(c, "cast", i));
  arr(json.combined_credits?.crew).forEach((c, i) => handle(c, "crew", i));

  return { person, stubs: [...stubs.values()], credits };
}

export function mapProviders(json: Json): ProviderRow[] {
  return arr(json.results)
    .filter((r) => num(r?.provider_id) !== null && str(r?.provider_name) !== null)
    .map((r) => ({
      id: r.provider_id,
      name: r.provider_name,
      logo_path: str(r.logo_path),
      display_priority: num(r.display_priority),
    }));
}

const MAX_EXTRAS_CAST = 5;
const AVAILABILITY_KINDS: readonly [string, Availability["kind"]][] = [
  ["flatrate", "stream"],
  ["free", "stream"],
  ["ads", "stream"],
  ["rent", "rent"],
  ["buy", "buy"],
];

// Postgres jsonb refuses NUL and lone surrogates, and one bad title would fail its whole batch, so
// every string that goes into an extras row is cleaned here: control characters other than newline
// (and DEL) and half-emoji are removed. Empty results become null.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function text(v: unknown): string | null {
  return typeof v === "string" ? str(v.replace(UNSAFE_CHARS, "")) : null;
}

function uniqueNames(items: Json[]): string[] {
  return [...new Set(items.map((p) => text(p?.name)).filter((n): n is string => n !== null))];
}

function codes(items: Json[]): string[] {
  return [...new Set(items.map(text).filter((c): c is string => c !== null))];
}

/**
 * Maps a `/movie/{id}` (with keywords, credits, watch/providers) or `/tv/{id}` (with keywords,
 * aggregate_credits, watch/providers) response. null for adult titles and nameless ones.
 */
export function mapExtras(json: Json, media: MediaType): TitleExtras | null {
  if (!json || json.adult === true) return null;
  const tmdbId = num(json.id);
  const name = text(media === "movie" ? json.title : json.name);
  if (tmdbId === null || name === null) return null;

  const date = str(media === "movie" ? json.release_date : json.first_air_date);
  const year = date !== null && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : null;

  const keywordList = media === "movie" ? json.keywords?.keywords : json.keywords?.results;
  const keywords = [...new Set(arr(keywordList).map((k) => text(k?.name)).filter((k): k is string => k !== null))];

  const originCountry = codes(arr(json.origin_country));
  const originCountries =
    media === "movie" && originCountry.length === 0
      ? codes(arr(json.production_countries).map((c) => c?.iso_3166_1))
      : originCountry;

  const credits = media === "movie" ? json.credits : json.aggregate_credits;
  const makers =
    media === "movie"
      ? uniqueNames(arr(credits?.crew).filter((c) => c?.job === "Director"))
      : uniqueNames(arr(json.created_by));
  const cast = uniqueNames(
    arr(credits?.cast)
      .map((c, i) => ({ c, order: num(c?.order) ?? Number.MAX_SAFE_INTEGER, i }))
      .sort((a, b) => a.order - b.order || a.i - b.i)
      .map(({ c }) => c),
  ).slice(0, MAX_EXTRAS_CAST);

  const availability = mapAvailability(json);

  return {
    media,
    tmdbId,
    name,
    year,
    genres: [...new Set(arr(json.genres).map((g) => text(g?.name)).filter((n): n is string => n !== null))],
    overview: text(json.overview),
    tagline: text(json.tagline),
    keywords,
    originCountries,
    originalLanguage: text(json.original_language),
    makers,
    cast,
    availability,
  };
}

/**
 * The US where-to-watch part of a title response (its appended `watch/providers`): TMDB's
 * flatrate, free and ads count as streaming. Each provider appears once per kind.
 */
export function mapAvailability(json: Json): Availability[] {
  const us = json?.["watch/providers"]?.results?.US;
  const availability: Availability[] = [];
  const seen = new Set<string>();
  for (const [key, kind] of AVAILABILITY_KINDS) {
    for (const p of arr(us?.[key])) {
      const providerId = num(p?.provider_id);
      const providerName = text(p?.provider_name);
      if (providerId === null || providerName === null || seen.has(`${providerId}:${kind}`)) continue;
      seen.add(`${providerId}:${kind}`);
      availability.push({ providerId, providerName, kind, displayPriority: num(p.display_priority) ?? 999 });
    }
  }
  return availability;
}

/** The rows the database stores for `mapAvailability`'s result. */
export function availabilityRows(availability: Availability[]): AvailabilityRow[] {
  return availability.map((a) => ({
    provider_id: a.providerId,
    provider_name: a.providerName,
    kind: a.kind,
    display_priority: a.displayPriority,
  }));
}

/** Whether a title response carries its `watch/providers` part (an empty one still counts). */
function hasWatchProviders(json: Json): boolean {
  const part = json?.["watch/providers"];
  return typeof part === "object" && part !== null;
}

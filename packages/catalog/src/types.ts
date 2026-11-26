// Row shapes sent to the SQL functions public.catalog_upsert(bundle) and
// public.catalog_upsert_stubs(stubs). Field names must match what the SQL reads.
// Rows are keyed by TMDB ids, never by our own database ids.

export type MediaType = "movie" | "tv";

export type TitleRow = {
  media_type: MediaType;
  tmdb_id: number;
  adult: boolean;
  name: string;
  slug: string;
  original_name: string | null;
  overview: string | null;
  tagline: string | null;
  release_date: string | null;
  last_air_date: string | null;
  status: string | null;
  runtime_minutes: number | null;
  genres: string[];
  poster_path: string | null;
  backdrop_path: string | null;
  trailer_youtube_key: string | null;
  original_language: string | null;
  certification: string | null;
  popularity: number;
  number_of_seasons: number | null;
  budget: number | null;
  revenue: number | null;
};

export type SeasonRow = {
  season_number: number;
  name: string | null;
  overview: string | null;
  air_date: string | null;
  poster_path: string | null;
  episode_count: number | null;
};

export type EpisodeRow = {
  tmdb_id: number;
  season_number: number;
  episode_number: number;
  name: string | null;
  overview: string | null;
  air_date: string | null;
  runtime_minutes: number | null;
  still_path: string | null;
};

export type PersonRow = {
  tmdb_id: number;
  name: string;
  slug: string;
  profile_path: string | null;
  known_for_department: string | null;
  popularity: number;
};

export type CreditRow = {
  person_tmdb_id: number;
  kind: "cast" | "crew";
  /** Character name for cast, job for crew. */
  role: string;
  department: string | null;
  sort_order: number | null;
};

export type CatalogBundle = {
  title: TitleRow;
  seasons: SeasonRow[];
  episodes: EpisodeRow[];
  people: PersonRow[];
  credits: CreditRow[];
};

export type CatalogStub = {
  kind: "title" | "person";
  /** Set for titles only. */
  media_type?: MediaType;
  tmdb_id: number;
  name: string;
  /** For a person stub this is the profile image path. */
  poster_path: string | null;
  release_date: string | null;
  popularity: number;
};

/** A person with the extra detail fields TMDB gives on the person endpoint. */
export type PersonDetail = PersonRow & {
  /** TMDB's adult flag. catalog_upsert_person refuses (returns null for) adult people. */
  adult: boolean;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
};

/** One entry of a person's filmography: a credit pointing at a title by TMDB id. */
export type FilmographyCreditRow = CreditRow & {
  media_type: MediaType;
  title_tmdb_id: number;
};

export type ProviderRow = {
  id: number;
  name: string;
  logo_path: string | null;
  display_priority: number | null;
};

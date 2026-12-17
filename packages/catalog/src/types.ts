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
  /**
   * US where-to-watch rows, stored with public.catalog_set_availability after the title. null when
   * the response had no where-to-watch part at all (then the stored rows are left alone).
   */
  availability: AvailabilityRow[] | null;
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

/** Where a title can be watched in the US. TMDB's flatrate, free and ads all count as "stream". */
export type Availability = {
  providerId: number;
  providerName: string;
  kind: "stream" | "rent" | "buy";
  displayPriority: number;
};

/** What recommendations need to know about a title, from one TMDB request (Tmdb.extras). */
export type TitleExtras = {
  media: MediaType;
  tmdbId: number;
  name: string;
  year: number | null;
  genres: string[];
  overview: string | null;
  tagline: string | null;
  keywords: string[];
  originCountries: string[];
  originalLanguage: string | null;
  /** Directors for a movie, creators for a show. */
  makers: string[];
  /** The first 5 cast members by billing order. */
  cast: string[];
  /** US only. */
  availability: Availability[];
};

/** One row sent to public.recs_extras_upsert(p_rows). Arrays are never null (the SQL rejects that). */
export type ExtrasRow = {
  title_id: number;
  keywords: string[];
  origin_countries: string[];
  fingerprint_text: string;
  availability: AvailabilityRow[];
};

/** One US where-to-watch row as the SQL functions store it (title_availability). */
export type AvailabilityRow = {
  provider_id: number;
  provider_name: string;
  kind: Availability["kind"];
  display_priority: number;
};

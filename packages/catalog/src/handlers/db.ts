// What the Edge Function handlers need from the database. The Deno wrappers in
// supabase/functions implement this with a service-role Supabase client; tests use a fake.
import type {
  AvailabilityRow,
  CatalogBundle,
  CatalogStub,
  FilmographyCreditRow,
  MediaType,
  PersonDetail,
  ProviderRow,
} from "../types.ts";

/** One row of public.search_catalog(q, max_results). */
export type LocalSearchRow = {
  kind: "title" | "person";
  id: number;
  media_type: MediaType | null;
  tmdb_id: number;
  name: string;
  year: number | null;
  image_path: string | null;
  score: number;
};

/** Our id for a row and when its TMDB details were last fetched (null = stub only). */
export type SyncRow = { id: number; details_synced_at: string | null };

export type PersonPayload = {
  person: PersonDetail;
  stubs: CatalogStub[];
  credits: FilmographyCreditRow[];
};

export type CatalogListKey =
  "trending_week" | "now_playing" | "upcoming" | "on_the_air" | "popular_movies" | "popular_tv";

export type CatalogDb = {
  searchCatalog(q: string, maxResults: number): Promise<LocalSearchRow[]>;
  findTitle(mediaType: MediaType, tmdbId: number): Promise<SyncRow | null>;
  findPerson(tmdbId: number): Promise<SyncRow | null>;
  /** public.catalog_upsert; null when the title was refused (adult). */
  upsertTitle(bundle: CatalogBundle): Promise<number | null>;
  /** public.catalog_upsert_stubs; the ids of the stored rows, in order. */
  upsertStubs(stubs: CatalogStub[]): Promise<number[]>;
  /** public.catalog_upsert_person; the person's id, or null when the person was refused (adult). */
  upsertPerson(payload: PersonPayload): Promise<number | null>;
  replaceList(listKey: CatalogListKey, titleIds: number[]): Promise<void>;
  upsertProviders(rows: ProviderRow[]): Promise<void>;
  /** public.catalog_set_availability: replaces the title's US where-to-watch rows. */
  setAvailability(titleId: number, rows: AvailabilityRow[]): Promise<void>;
};

export type HandlerResult<T> = { status: number; body: T };

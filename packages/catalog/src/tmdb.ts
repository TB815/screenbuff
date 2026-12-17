import {
  mapExtras,
  mapListResults,
  mapMovie,
  mapPersonCredits,
  mapProviders,
  mapSearchResults,
  mapShow,
  planSeasonRequests,
} from "./map.ts";
import type { Json } from "./map.ts";
import type {
  CatalogBundle,
  CatalogStub,
  FilmographyCreditRow,
  MediaType,
  PersonDetail,
  ProviderRow,
  TitleExtras,
} from "./types.ts";

export class TmdbError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "TmdbError";
    this.status = status;
  }
}

export type TmdbOptions = {
  /** TMDB "API Read Access Token" (sent as a Bearer token). */
  token: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  /** Gives up on one TMDB request after this many milliseconds (TmdbError 504). Default 8000. */
  timeoutMs?: number;
  /** Waits this many milliseconds. Replaceable so tests don't really wait. */
  sleep?: (ms: number) => Promise<void>;
};

export type Tmdb = {
  movie(id: number): Promise<CatalogBundle>;
  show(id: number): Promise<CatalogBundle>;
  person(id: number): Promise<{ person: PersonDetail; stubs: CatalogStub[]; credits: FilmographyCreditRow[] }>;
  searchMulti(query: string): Promise<CatalogStub[]>;
  /** Looks a title up by IMDb id (like "tt0111161"); a movie hit wins over a show hit. null when TMDB has neither. */
  findByImdb(imdbId: string): Promise<{ media: MediaType; tmdbId: number } | null>;
  /** Movie-only search by name, narrowed to a release year when one is given. */
  searchMovie(query: string, year: number | null): Promise<CatalogStub[]>;
  /** Show-only search by name, narrowed to a first-air year when one is given. */
  searchShow(query: string, year: number | null): Promise<CatalogStub[]>;
  /** `path` like "/trending/all/week" or "/movie/now_playing"; `params` adds query values such as region. */
  list(path: string, page: number, params?: Record<string, string>): Promise<CatalogStub[]>;
  /** US streaming providers for movies (the default) or TV. */
  providers(media?: MediaType): Promise<ProviderRow[]>;
  /** Keywords, makers, top cast and US availability for recommendations, in one request. null for adult titles. */
  extras(media: MediaType, tmdbId: number): Promise<TitleExtras | null>;
};

const DEFAULT_BASE_URL = "https://api.themoviedb.org/3";
const MAX_RETRY_WAIT_MS = 10_000;
const DEFAULT_TIMEOUT_MS = 8_000;

export function createTmdb(options: TmdbOptions): Tmdb {
  const fetchFn = options.fetch ?? fetch;
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  /**
   * One HTTP request, including reading its body, limited to timeoutMs. The abort signal cancels
   * the real request; the race also covers a fetch that ignores the signal.
   */
  async function timed(url: string, path: string): Promise<{ status: number; headers: Headers; json: Json }> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = () => new TmdbError(504, `TMDB timed out after ${timeoutMs} ms for ${path}`);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(timedOut());
      }, timeoutMs);
    });
    const attempt = (async () => {
      const res = await fetchFn(url, {
        headers: { Authorization: `Bearer ${options.token}`, Accept: "application/json" },
        signal: controller.signal,
      });
      // The body is read inside the time limit too; error bodies aren't needed.
      return { status: res.status, headers: res.headers, json: res.ok ? await res.json() : null };
    })();
    attempt.catch(() => {}); // a late failure after the timeout must not be an unhandled rejection
    try {
      return await Promise.race([attempt, timeout]);
    } catch (err) {
      if (!(err instanceof TmdbError) && controller.signal.aborted) throw timedOut();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function get(path: string, params: Record<string, string> = {}): Promise<Json> {
    const url = new URL(`${baseUrl}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("language", "en-US");

    let res = await timed(url.toString(), path);
    if (res.status === 429) {
      const header = res.headers.get("retry-after");
      const seconds = header === null || header.trim() === "" ? NaN : Number(header);
      const waitMs = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000;
      await sleep(Math.min(waitMs, MAX_RETRY_WAIT_MS));
      res = await timed(url.toString(), path);
    }
    if (res.status < 200 || res.status > 299) throw new TmdbError(res.status, `TMDB ${res.status} for ${path}`);
    return res.json;
  }

  return {
    async movie(id) {
      return mapMovie(await get(`/movie/${id}`, { append_to_response: "credits,videos,release_dates,watch/providers" }));
    },

    async show(id) {
      const json = await get(`/tv/${id}`, { append_to_response: "aggregate_credits,content_ratings,videos,watch/providers" });
      const numbers: number[] = (Array.isArray(json.seasons) ? json.seasons : [])
        .map((s: { season_number?: unknown }) => s.season_number)
        .filter((n: unknown): n is number => typeof n === "number");
      const seasons: unknown[] = [];
      for (const group of planSeasonRequests(numbers)) {
        const batch = await get(`/tv/${id}`, { append_to_response: group.join(",") });
        for (const key of group) {
          // A missing season would make the database mark its episodes as removed, so refuse the partial bundle.
          if (!batch[key]) throw new TmdbError(502, `TMDB response for /tv/${id} is missing ${key}`);
          seasons.push(batch[key]);
        }
      }
      return mapShow(json, seasons);
    },

    async person(id) {
      return mapPersonCredits(await get(`/person/${id}`, { append_to_response: "combined_credits" }));
    },

    async searchMulti(query) {
      return mapSearchResults(await get("/search/multi", { query, page: "1", include_adult: "false" }));
    },

    async findByImdb(imdbId) {
      const json = await get(`/find/${encodeURIComponent(imdbId)}`, { external_source: "imdb_id" });
      const firstId = (value: unknown): number | null => {
        const first: unknown = Array.isArray(value) ? value[0] : undefined;
        const id = typeof first === "object" && first !== null ? (first as { id?: unknown }).id : undefined;
        return typeof id === "number" ? id : null;
      };
      const movieId = firstId(json.movie_results);
      if (movieId !== null) return { media: "movie", tmdbId: movieId };
      const showId = firstId(json.tv_results);
      return showId !== null ? { media: "tv", tmdbId: showId } : null;
    },

    async searchMovie(query, year) {
      const params: Record<string, string> = { query, page: "1", include_adult: "false" };
      if (year !== null) params.year = String(year);
      return mapListResults(await get("/search/movie", params), "movie");
    },

    async searchShow(query, year) {
      const params: Record<string, string> = { query, page: "1", include_adult: "false" };
      if (year !== null) params.first_air_date_year = String(year);
      return mapListResults(await get("/search/tv", params), "tv");
    },

    async list(path, page, params = {}) {
      const media: MediaType | undefined = path.startsWith("/movie") ? "movie" : path.startsWith("/tv") ? "tv" : undefined;
      return mapListResults(await get(path, { ...params, page: String(page) }), media);
    },

    async providers(media = "movie") {
      return mapProviders(await get(`/watch/providers/${media}`, { watch_region: "US" }));
    },

    async extras(media, tmdbId) {
      const append = media === "movie" ? "keywords,credits,watch/providers" : "keywords,aggregate_credits,watch/providers";
      return mapExtras(await get(`/${media}/${tmdbId}`, { append_to_response: append }), media);
    },
  };
}

import { describe, expect, it, vi } from "vitest";
import movie from "../fixtures/movie.json";
import tv from "../fixtures/tv.json";
import simpsons from "../fixtures/tv-36-seasons.json";
import person from "../fixtures/person.json";
import searchMulti from "../fixtures/search-multi.json";
import trending from "../fixtures/trending-all-week.json";
import providers from "../fixtures/watch-providers-movie.json";
import { createTmdb, TmdbError } from "./tmdb.ts";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("createTmdb", () => {
  it("sends the bearer token and language=en-US", async () => {
    const fetchFn = vi.fn(async () => json(movie));
    const tmdb = createTmdb({ token: "tok", fetch: fetchFn as unknown as typeof fetch });
    const bundle = await tmdb.movie(693134);
    expect(bundle.title.name).toBe("Dune: Part Two");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const u = new URL(url);
    expect(u.pathname).toBe("/3/movie/693134");
    expect(u.searchParams.get("language")).toBe("en-US");
    expect(u.searchParams.get("append_to_response")).toBe("credits,videos,release_dates");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("retries once after Retry-After on a 429", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429, { "retry-after": "2" }))
      .mockResolvedValueOnce(json(person));
    const sleep = vi.fn(async () => {});
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch, sleep });
    const r = await tmdb.person(17419);
    expect(r.person.name).toBe("Bryan Cranston");
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("throws TmdbError after a second 429", async () => {
    const fetchFn = vi.fn(async () => json({}, 429, { "retry-after": "0" }));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch, sleep: async () => {} });
    await expect(tmdb.movie(1)).rejects.toMatchObject({ name: "TmdbError", status: 429 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("throws TmdbError with status 404", async () => {
    const fetchFn = vi.fn(async () => json({ status_message: "nope" }, 404));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const err = await tmdb.movie(1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TmdbError);
    expect((err as TmdbError).status).toBe(404);
  });

  it("uses a 1000 ms default wait for a 429 without Retry-After", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({}, 429)).mockResolvedValueOnce(json(person));
    const sleep = vi.fn(async () => {});
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch, sleep });
    await tmdb.person(17419);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("show() rejects with TmdbError when a batch omits a requested season", async () => {
    const fetchFn = vi.fn(async (input: string) => {
      const append = new URL(input).searchParams.get("append_to_response") ?? "";
      if (!append.includes("season/")) return json({ ...tv, seasons: tv.seasons });
      const body: Record<string, unknown> = {};
      for (const key of append.split(",").slice(1)) body[key] = { season_number: 2, episodes: [] };
      return json(body);
    });
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    await expect(tmdb.show(1396)).rejects.toBeInstanceOf(TmdbError);
  });

  it("show() fetches the show, then every season in batches of 20", async () => {
    const seasons = simpsons.seasons;
    const showBody = { ...tv, seasons: seasons.map((s) => ({ ...s })) };
    const calls: string[] = [];
    const fetchFn = vi.fn(async (input: string) => {
      const u = new URL(input);
      calls.push(u.search);
      const append = u.searchParams.get("append_to_response") ?? "";
      if (append.includes("season/")) {
        const body: Record<string, unknown> = {};
        for (const key of append.split(",")) {
          const n = Number(key.replace("season/", ""));
          body[key] = { season_number: n, name: `S${n}`, overview: "", air_date: null, poster_path: null, episodes: [
            { id: 1000 + n, season_number: n, episode_number: 1, name: "e", overview: "", air_date: null, runtime: null, still_path: null },
          ] };
        }
        return json(body);
      }
      return json(showBody);
    });
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const b = await tmdb.show(1396);
    expect(fetchFn).toHaveBeenCalledTimes(1 + Math.ceil(seasons.length / 20));
    expect(calls[0]).toContain("aggregate_credits");
    expect(b.seasons.length).toBe(seasons.length);
    expect(b.episodes.length).toBe(seasons.length);
  });

  it("searchMulti, list and providers map their results", async () => {
    const fetchFn = vi.fn(async (input: string) => {
      const u = new URL(input);
      if (u.pathname.endsWith("/search/multi")) return json(searchMulti);
      if (u.pathname.endsWith("/watch/providers/movie")) return json(providers);
      return json(trending);
    });
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    expect((await tmdb.searchMulti("breaking")).length).toBe(searchMulti.results.length - 1);
    expect((await tmdb.list("/trending/all/week", 2)).length).toBe(trending.results.length);
    expect((await tmdb.providers()).length).toBe(providers.results.length);
    const urls = fetchFn.mock.calls.map((c) => new URL(c[0] as string));
    expect(urls[0]!.searchParams.get("query")).toBe("breaking");
    expect(urls[1]!.searchParams.get("page")).toBe("2");
    expect(urls[2]!.searchParams.get("watch_region")).toBe("US");
    expect(urls.every((u) => u.searchParams.get("language") === "en-US")).toBe(true);
  });

  describe("matching lookups", () => {
    const withBody = (body: unknown) => {
      const fetchFn = vi.fn(async () => json(body));
      const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch, sleep: async () => {} });
      const lastUrl = () => new URL((fetchFn.mock.calls as unknown as [string][]).at(-1)![0]);
      return { fetchFn, tmdb, lastUrl };
    };

    it("findByImdb prefers a movie hit and builds the find URL", async () => {
      const { tmdb, lastUrl } = withBody({ movie_results: [{ id: 278 }], tv_results: [{ id: 1 }] });
      expect(await tmdb.findByImdb("tt0111161")).toEqual({ media: "movie", tmdbId: 278 });
      expect(lastUrl().pathname).toBe("/3/find/tt0111161");
      expect(lastUrl().searchParams.get("external_source")).toBe("imdb_id");
    });

    it("findByImdb falls back to a show, and returns null when nothing matches", async () => {
      expect(await withBody({ movie_results: [], tv_results: [{ id: 1396 }] }).tmdb.findByImdb("tt0903747")).toEqual({
        media: "tv",
        tmdbId: 1396,
      });
      expect(await withBody({ movie_results: [], tv_results: [] }).tmdb.findByImdb("tt0")).toBeNull();
      expect(await withBody({}).tmdb.findByImdb("tt0")).toBeNull();
    });

    it("searchMovie sends year only when it is not null and maps stubs as movies", async () => {
      const body = { results: [{ id: 5, title: "Heat", release_date: "1995-12-15", poster_path: "/h.jpg", popularity: 3 }] };
      const a = withBody(body);
      const stubs = await a.tmdb.searchMovie("Heat", 1995);
      expect(stubs).toEqual([
        { kind: "title", media_type: "movie", tmdb_id: 5, name: "Heat", poster_path: "/h.jpg", release_date: "1995-12-15", popularity: 3 },
      ]);
      expect(a.lastUrl().pathname).toBe("/3/search/movie");
      expect(a.lastUrl().searchParams.get("query")).toBe("Heat");
      expect(a.lastUrl().searchParams.get("year")).toBe("1995");
      const b = withBody(body);
      await b.tmdb.searchMovie("Heat", null);
      expect(b.lastUrl().searchParams.has("year")).toBe(false);
    });

    it("searchShow uses first_air_date_year only when not null and maps stubs as tv", async () => {
      const body = { results: [{ id: 9, name: "Lost", first_air_date: "2004-09-22", poster_path: null }] };
      const a = withBody(body);
      const stubs = await a.tmdb.searchShow("Lost", 2004);
      expect(stubs[0]).toMatchObject({ kind: "title", media_type: "tv", tmdb_id: 9, name: "Lost", release_date: "2004-09-22" });
      expect(a.lastUrl().pathname).toBe("/3/search/tv");
      expect(a.lastUrl().searchParams.get("first_air_date_year")).toBe("2004");
      const b = withBody(body);
      await b.tmdb.searchShow("Lost", null);
      expect(b.lastUrl().searchParams.has("first_air_date_year")).toBe(false);
    });

    it("all three retry once after a 429", async () => {
      const calls: Array<(t: ReturnType<typeof createTmdb>) => Promise<unknown>> = [
        (t) => t.findByImdb("tt1"),
        (t) => t.searchMovie("x", 2000),
        (t) => t.searchShow("x", null),
      ];
      for (const call of calls) {
        const fetchFn = vi
          .fn()
          .mockResolvedValueOnce(json({}, 429, { "retry-after": "1" }))
          .mockResolvedValueOnce(json({ results: [], movie_results: [], tv_results: [] }));
        const sleep = vi.fn(async () => {});
        const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch, sleep });
        await call(tmdb);
        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(sleep).toHaveBeenCalledWith(1000);
      }
    });
  });

  it("times out a request that never settles with TmdbError 504", async () => {
    let signal: AbortSignal | undefined;
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch, timeoutMs: 20 });
    const err = await tmdb.movie(1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TmdbError);
    expect((err as TmdbError).status).toBe(504);
    expect(signal?.aborted).toBe(true);
  });

  it("uses an 8 second timeout by default", async () => {
    vi.useFakeTimers();
    try {
      const fetchFn = vi.fn(() => new Promise<Response>(() => {}));
      const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
      const result = tmdb.movie(1).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(7_999);
      expect(fetchFn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await result).toMatchObject({ name: "TmdbError", status: 504 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("list passes extra params (region) and providers can ask for TV", async () => {
    const fetchFn = vi.fn(async (input: string) => {
      const u = new URL(input);
      if (u.pathname.includes("/watch/providers/")) return json(providers);
      return json(trending);
    });
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    await tmdb.list("/movie/now_playing", 3, { region: "US" });
    await tmdb.providers("tv");
    const urls = fetchFn.mock.calls.map((c) => new URL(c[0] as string));
    expect(urls[0]!.searchParams.get("region")).toBe("US");
    expect(urls[0]!.searchParams.get("page")).toBe("3");
    expect(urls[1]!.pathname).toBe("/3/watch/providers/tv");
    expect(urls[1]!.searchParams.get("watch_region")).toBe("US");
  });
});

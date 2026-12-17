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
    expect(u.searchParams.get("append_to_response")).toBe("credits,videos,release_dates,watch/providers");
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
    expect(new URL(`https://x${calls[0]}`).searchParams.get("append_to_response")).toContain("watch/providers");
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

describe("extras", () => {
  const usProviders = {
    results: {
      US: {
        link: "https://www.themoviedb.org/movie/693134-dune-part-two/watch?locale=US",
        flatrate: [{ provider_id: 1899, provider_name: "Max", display_priority: 2 }],
        free: [{ provider_id: 300, provider_name: "Pluto TV", display_priority: 30 }],
        rent: [{ provider_id: 2, provider_name: "Apple TV", display_priority: 4 }],
        buy: [
          { provider_id: 2, provider_name: "Apple TV", display_priority: 4 },
          { provider_id: 10, provider_name: "Amazon Video", display_priority: 6 },
        ],
      },
      GB: { flatrate: [{ provider_id: 8, provider_name: "Netflix", display_priority: 1 }] },
    },
  };

  it("extras maps a movie", async () => {
    const body = {
      ...movie,
      production_countries: [{ iso_3166_1: "US", name: "United States of America" }, { iso_3166_1: "CA", name: "Canada" }],
      keywords: { keywords: [{ id: 1, name: "desert" }, { id: 2, name: "messiah" }] },
      "watch/providers": usProviders,
    };
    const fetchFn = vi.fn(async () => json(body));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const e = await tmdb.extras("movie", 693134);

    const u = new URL((fetchFn.mock.calls[0] as unknown as [string])[0]);
    expect(u.pathname).toBe("/3/movie/693134");
    expect(u.searchParams.get("append_to_response")).toBe("keywords,credits,watch/providers");
    expect(fetchFn).toHaveBeenCalledTimes(1);

    expect(e).toEqual({
      media: "movie",
      tmdbId: 693134,
      name: "Dune: Part Two",
      year: 2024,
      genres: ["Science Fiction", "Adventure"],
      overview: movie.overview,
      tagline: "Long live the fighters.",
      keywords: ["desert", "messiah"],
      originCountries: ["US", "CA"],
      originalLanguage: "en",
      makers: ["Denis Villeneuve"],
      cast: ["Timothée Chalamet", "Zendaya", "Rebecca Ferguson", "Javier Bardem", "Josh Brolin"],
      availability: [
        { providerId: 1899, providerName: "Max", kind: "stream", displayPriority: 2 },
        { providerId: 300, providerName: "Pluto TV", kind: "stream", displayPriority: 30 },
        { providerId: 2, providerName: "Apple TV", kind: "rent", displayPriority: 4 },
        { providerId: 2, providerName: "Apple TV", kind: "buy", displayPriority: 4 },
        { providerId: 10, providerName: "Amazon Video", kind: "buy", displayPriority: 6 },
      ],
    });
  });

  it("extras prefers a movie's origin_country and orders cast by order", async () => {
    const body = {
      ...movie,
      origin_country: ["FR"],
      production_countries: [{ iso_3166_1: "US" }],
      credits: {
        cast: [
          { name: "Sixth", order: 5 },
          { name: "Second", order: 1 },
          { name: "First", order: 0 },
        ],
        crew: [],
      },
    };
    const fetchFn = vi.fn(async () => json(body));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const e = await tmdb.extras("movie", 1);
    expect(e?.originCountries).toEqual(["FR"]);
    expect(e?.cast).toEqual(["First", "Second", "Sixth"]);
    expect(e?.makers).toEqual([]);
    expect(e?.keywords).toEqual([]);
    expect(e?.availability).toEqual([]);
  });

  it("extras maps a show", async () => {
    const body = {
      ...tv,
      origin_country: ["US"],
      keywords: { results: [{ id: 9, name: "drug cartel" }, { id: 10, name: "antihero" }] },
      "watch/providers": {
        results: { US: { ads: [{ provider_id: 207, provider_name: "Roku Channel", display_priority: 9 }] } },
      },
    };
    const fetchFn = vi.fn(async () => json(body));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const e = await tmdb.extras("tv", 1396);

    const u = new URL((fetchFn.mock.calls[0] as unknown as [string])[0]);
    expect(u.pathname).toBe("/3/tv/1396");
    expect(u.searchParams.get("append_to_response")).toBe("keywords,aggregate_credits,watch/providers");

    expect(e).toMatchObject({
      media: "tv",
      tmdbId: 1396,
      name: "Breaking Bad",
      year: 2008,
      keywords: ["drug cartel", "antihero"],
      originCountries: ["US"],
      makers: ["Vince Gilligan"],
      cast: ["Bryan Cranston", "Aaron Paul", "Anna Gunn", "RJ Mitte", "Dean Norris"],
      availability: [{ providerId: 207, providerName: "Roku Channel", kind: "stream", displayPriority: 9 }],
    });
  });

  it("extras returns null for adult", async () => {
    const fetchFn = vi.fn(async () => json({ ...movie, adult: true }));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    expect(await tmdb.extras("movie", 1)).toBeNull();
  });
});

describe("extras text cleaning", () => {
  it("removes NUL and other control characters and lone surrogates from every string", async () => {
    const lone = "\uD83C"; // half of an emoji
    const body = {
      ...movie,
      title: `Dune${lone}: Part Two`,
      overview: "Paul\u0000 unites\u0007 with\r the Fremen.\nA second line\u007F." + lone,
      tagline: `\uDC00Long live\t the fighters.`,
      genres: [{ name: "Science\u0001 Fiction" }],
      origin_country: ["U\u0000S"],
      keywords: { keywords: [{ id: 1, name: "des\u0000ert" }, { id: 2, name: "\u0000" }] },
      credits: { cast: [{ name: "Zen\u0000daya", order: 0 }], crew: [{ name: "Denis\u001F Villeneuve", job: "Director" }] },
      "watch/providers": {
        results: { US: { flatrate: [{ provider_id: 1, provider_name: "Ma\u0000x" + lone, display_priority: 1 }] } },
      },
    };
    const fetchFn = vi.fn(async () => json(body));
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const e = await tmdb.extras("movie", 693134);
    expect(e).toMatchObject({
      name: "Dune: Part Two",
      overview: "Paul unites with the Fremen.\nA second line.",
      tagline: "Long live the fighters.",
      genres: ["Science Fiction"],
      originCountries: ["US"],
      keywords: ["desert"],
      cast: ["Zendaya"],
      makers: ["Denis Villeneuve"],
      availability: [{ providerId: 1, providerName: "Max", kind: "stream", displayPriority: 1 }],
    });
    // Real emoji (a full surrogate pair) are kept.
    fetchFn.mockImplementationOnce(async () => json({ ...movie, overview: "Sand 🏜️ worms" }));
    expect((await tmdb.extras("movie", 693134))?.overview).toBe("Sand 🏜️ worms");
  });
});

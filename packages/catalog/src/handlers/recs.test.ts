import { describe, expect, it, vi } from "vitest";
import { textMd5 } from "../fingerprint.ts";
import { EmbedError, type Embedder } from "../openai.ts";
import { createTmdb, TmdbError, type Tmdb } from "../tmdb.ts";
import type { CatalogStub, MediaType, TitleExtras } from "../types.ts";
import { fakeRecsDb, fakeTmdb } from "./fakes.ts";
import { extrasRow, handleRecsKick, handleRecsNightly, RECS_POOL_LISTS, recsPoolPages } from "./recs.ts";

const TOTAL_PAGES = RECS_POOL_LISTS.reduce((n, l) => n + l.pages, 0);

const stub = (media: MediaType, tmdb_id: number): CatalogStub => ({
  kind: "title",
  media_type: media,
  tmdb_id,
  name: `T${tmdb_id}`,
  poster_path: null,
  release_date: "2020-01-01",
  popularity: 1,
});

const extrasFor = (media: MediaType, tmdbId: number): TitleExtras => ({
  media,
  tmdbId,
  name: `T${tmdbId}`,
  year: 2020,
  genres: ["Drama"],
  overview: null,
  tagline: null,
  keywords: ["grief"],
  originCountries: ["US"],
  originalLanguage: "en",
  makers: [],
  cast: [],
  availability: [{ providerId: 8, providerName: "Netflix", kind: "stream", displayPriority: 1 }],
});

const todo = (titleId: number, media: MediaType = "movie") => ({ titleId, media, tmdbId: titleId });

function fakeEmbedder(impl?: Embedder["embed"]): Embedder & { embed: ReturnType<typeof vi.fn> } {
  return { embed: vi.fn(impl ?? (async (texts: string[]) => texts.map((_, i) => [i, 0.5]))) };
}

/** A TMDB whose pool lists are empty except page 1 of /movie/top_rated, and whose extras work. */
function workingTmdb(overrides: Partial<Tmdb> = {}) {
  return fakeTmdb({
    list: vi.fn(async (path: string, page: number) =>
      path === "/movie/top_rated" && page === 1 ? [stub("movie", 1), stub("movie", 2)] : [],
    ),
    extras: vi.fn(async (media: MediaType, id: number) => extrasFor(media, id)),
    ...overrides,
  });
}

const clock = () => {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
};

describe("RECS_POOL_LISTS", () => {
  it("walks top rated, popular and new releases", () => {
    expect(RECS_POOL_LISTS.map((l) => [l.path, l.pages])).toEqual([
      ["/movie/top_rated", 100],
      ["/tv/top_rated", 50],
      ["/movie/popular", 20],
      ["/tv/popular", 20],
      ["/movie/now_playing", 3],
      ["/tv/on_the_air", 3],
    ]);
    const pages = recsPoolPages();
    expect(pages.length).toBe(TOTAL_PAGES);
    expect(pages[0]).toMatchObject({ path: "/movie/top_rated", page: 1 });
    expect(pages[100]).toMatchObject({ path: "/tv/top_rated", page: 1 });
    expect(pages[TOTAL_PAGES - 1]).toMatchObject({ path: "/tv/on_the_air", page: 3 });
  });
});

describe("handleRecsNightly", () => {
  it("nightly runs pool, extras, fingerprints, builds in order", async () => {
    const db = fakeRecsDb({ extrasTodo: { "": [todo(1), todo(2)] }, usersToBuild: ["u1", "u2"] });
    const tmdb = workingTmdb();
    const embedder = fakeEmbedder();
    const r = await handleRecsNightly(
      { tmdb, db, embedder, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: 0 },
    );

    expect(r).toEqual({ next: null, done: { pool: 2, extras: 2, fingerprints: 2, built: 2 } });
    expect(tmdb.list).toHaveBeenCalledTimes(TOTAL_PAGES);
    expect(db.pool).toEqual(new Set([1, 2]));

    const names = db.names();
    const last = (n: string) => names.lastIndexOf(n);
    const first = (n: string) => names.indexOf(n);
    expect(last("poolAdd")).toBeLessThan(first("extrasTodo"));
    expect(last("upsertExtras")).toBeLessThan(first("fingerprintTodo"));
    expect(last("storeFingerprints")).toBeLessThan(first("usersToBuild"));
    expect(db.build.mock.calls.map((c) => c[0])).toEqual(["u1", "u2"]);

    // Extras rows match recs_extras_upsert's jsonb shape.
    const rows = db.upsertExtras.mock.calls[0]![0];
    expect(rows[0]).toEqual({
      title_id: 1,
      keywords: ["grief"],
      origin_countries: ["US"],
      fingerprint_text: expect.stringContaining("T1 (2020)"),
      availability: [{ provider_id: 8, provider_name: "Netflix", kind: "stream", display_priority: 1 }],
    });
    // Fingerprints carry the Postgres-compatible md5 of the exact text, and the model name.
    const [stored, model] = db.storeFingerprints.mock.calls[0]!;
    expect(model).toBe("text-embedding-3-small");
    expect(stored[0]).toEqual({ titleId: 1, textMd5: textMd5(rows[0]!.fingerprint_text), embedding: [0, 0.5] });
    expect(embedder.embed).toHaveBeenCalledWith([rows[0]!.fingerprint_text, rows[1]!.fingerprint_text]);
  });

  it("fetches extras in batches of 40, at most 4 TMDB requests at once", async () => {
    const queue = Array.from({ length: 90 }, (_, i) => todo(i + 1));
    const db = fakeRecsDb({ extrasTodo: { "": queue } });
    let running = 0;
    let most = 0;
    const tmdb = workingTmdb({
      extras: vi.fn(async (media: MediaType, id: number) => {
        running++;
        most = Math.max(most, running);
        await new Promise((r) => setTimeout(r, 1));
        running--;
        return extrasFor(media, id);
      }),
    });
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: TOTAL_PAGES },
    );
    expect(r.done.extras).toBe(90);
    expect(db.extrasTodo.mock.calls.map((c) => c[0])).toEqual([40, 40, 40, 40]);
    expect(db.upsertExtras.mock.calls.map((c) => c[0].length)).toEqual([40, 40, 10]);
    expect(most).toBe(4);
  });

  it("a whole batch of refused titles (adult or 404) does not block the titles behind it", async () => {
    const queue = Array.from({ length: 50 }, (_, i) => todo(i + 1));
    const db = fakeRecsDb({ extrasTodo: { "": queue } });
    const tmdb = workingTmdb({
      extras: vi.fn(async (media: MediaType, id: number) => {
        if (id <= 20) return null;
        if (id <= 40) throw new TmdbError(404, "not found");
        return extrasFor(media, id);
      }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: TOTAL_PAGES },
    );
    warn.mockRestore();
    expect(r.done.extras).toBe(10);
    expect(db.upsertExtras.mock.calls.flatMap((c) => c[0].map((x) => x.title_id))).toEqual(
      Array.from({ length: 10 }, (_, i) => i + 41),
    );
    expect(db.extrasTodo.mock.calls.map((c) => c[0])).toEqual([40, 80, 80]);
  });

  it("a batch where TMDB only fails with server errors stops the extras stage", async () => {
    const queue = Array.from({ length: 50 }, (_, i) => todo(i + 1));
    const db = fakeRecsDb({ extrasTodo: { "": queue }, usersToBuild: ["u1"] });
    const tmdb = workingTmdb({
      extras: vi.fn(async (_media: MediaType, id: number) => {
        if (id <= 5) return null;
        throw new TmdbError(503, "down");
      }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: TOTAL_PAGES },
    );
    warn.mockRestore();
    expect(db.extrasTodo).toHaveBeenCalledTimes(1);
    expect(tmdb.extras).toHaveBeenCalledTimes(40);
    expect(r.done).toEqual({ pool: 0, extras: 0, fingerprints: 0, built: 1 });
  });

  it("skips adult and failed titles without stopping the batch", async () => {
    const db = fakeRecsDb({ extrasTodo: { "": [todo(1), todo(2), todo(3)] } });
    const tmdb = workingTmdb({
      extras: vi.fn(async (media: MediaType, id: number) => {
        if (id === 1) return null;
        if (id === 2) throw new TmdbError(500, "boom");
        return extrasFor(media, id);
      }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: TOTAL_PAGES },
    );
    warn.mockRestore();
    expect(r.done.extras).toBe(1);
    expect(db.upsertExtras.mock.calls.map((c) => c[0].map((x) => x.title_id))).toEqual([[3]]);
    // Titles 1 and 2 stay in the queue, so the next batch would repeat them: the stage stops instead.
    expect(r.next).toBeNull();
  });

  it("nightly skips fingerprints without an embedder", async () => {
    const db = fakeRecsDb({ extrasTodo: { "": [todo(1)] }, usersToBuild: ["u1"] });
    const r = await handleRecsNightly(
      { tmdb: workingTmdb(), db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: TOTAL_PAGES },
    );
    expect(db.fingerprintTodo).not.toHaveBeenCalled();
    expect(db.storeFingerprints).not.toHaveBeenCalled();
    expect(r).toEqual({ next: null, done: { pool: 0, extras: 1, fingerprints: 0, built: 1 } });
  });

  it("skips the pool and extras without TMDB", async () => {
    const db = fakeRecsDb({ fingerprintTodo: { "": [{ titleId: 7, text: "Seven" }] }, usersToBuild: ["u1"] });
    const r = await handleRecsNightly(
      { tmdb: null, db, embedder: fakeEmbedder(), now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: 0 },
    );
    expect(db.upsertStubs).not.toHaveBeenCalled();
    expect(db.extrasTodo).not.toHaveBeenCalled();
    expect(r).toEqual({ next: null, done: { pool: 0, extras: 0, fingerprints: 1, built: 1 } });
  });

  it("stops fingerprinting when OpenAI fails, and still builds", async () => {
    const db = fakeRecsDb({ fingerprintTodo: { "": [{ titleId: 7, text: "Seven" }] }, usersToBuild: ["u1"] });
    const embedder = fakeEmbedder(async () => {
      throw new EmbedError(500, "down");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb: null, db, embedder, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: 0 },
    );
    warn.mockRestore();
    expect(embedder.embed).toHaveBeenCalledTimes(1);
    expect(r.done).toEqual({ pool: 0, extras: 0, fingerprints: 0, built: 1 });
  });

  it("nightly hands on a cursor when the budget runs out", async () => {
    const c = clock();
    const tmdb = workingTmdb({
      list: vi.fn(async (path: string, page: number) => {
        c.advance(1_000);
        return [stub(path.startsWith("/tv") ? "tv" : "movie", page)];
      }),
    });
    const db = fakeRecsDb({ usersToBuild: ["u1"] });
    // Each group of 4 pages costs 4 s: groups start at 0, 4, 8 s; the one at 12 s is past the budget.
    const r = await handleRecsNightly(
      { tmdb, db, embedder: fakeEmbedder(), now: c.now, budgetMs: 10_000 },
      { hop: 3, poolPage: 8 },
    );
    expect(r.next).toEqual({ hop: 4, poolPage: 20 });
    expect(tmdb.list).toHaveBeenCalledTimes(12);
    expect(tmdb.list).toHaveBeenNthCalledWith(1, "/movie/top_rated", 9, {});
    expect(r.done.pool).toBe(12);
    expect(db.extrasTodo).not.toHaveBeenCalled();
    expect(db.build).not.toHaveBeenCalled();
  });

  it("asks for US releases on the now playing list", async () => {
    const tmdb = workingTmdb();
    const db = fakeRecsDb();
    await handleRecsNightly(
      { tmdb, db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: TOTAL_PAGES - 6 },
    );
    expect(tmdb.list).toHaveBeenCalledWith("/movie/now_playing", 1, { region: "US" });
    expect(tmdb.list).toHaveBeenCalledWith("/tv/on_the_air", 3, {});
  });

  it("keeps walking the pool when a list page fails", async () => {
    const tmdb = workingTmdb({
      list: vi.fn(async (path: string, page: number) => {
        if (page === 2) throw new TmdbError(500, "boom");
        return path === "/movie/top_rated" && page === 1 ? [stub("movie", 1)] : [];
      }),
    });
    const db = fakeRecsDb();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: () => 0, budgetMs: 100_000 },
      { hop: 0, poolPage: 0 },
    );
    warn.mockRestore();
    expect(tmdb.list).toHaveBeenCalledTimes(TOTAL_PAGES);
    expect(r.done.pool).toBe(1);
  });

  it("chain stops when a run makes no progress", async () => {
    const c = clock();
    // TMDB answers so slowly that the budget is gone before one title's extras are saved.
    const tmdb = workingTmdb({
      extras: vi.fn(async () => {
        c.advance(60_000);
        throw new TmdbError(504, "timed out");
      }),
    });
    const db = fakeRecsDb({
      extrasTodo: { "": Array.from({ length: 80 }, (_, i) => todo(i + 1)) },
      usersToBuild: ["u1"],
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: c.now, budgetMs: 30_000 },
      { hop: 5, poolPage: TOTAL_PAGES },
    );
    warn.mockRestore();
    // The first request uses up the budget, so the other 39 in its batch are never started.
    expect(tmdb.extras).toHaveBeenCalledTimes(1);
    expect(db.build).not.toHaveBeenCalled();
    expect(r).toEqual({ next: null, done: { pool: 0, extras: 0, fingerprints: 0, built: 0 } });
  });

  it("hands on when the budget runs out after some progress", async () => {
    const c = clock();
    const tmdb = workingTmdb({
      extras: vi.fn(async (media: MediaType, id: number) => {
        c.advance(1_000);
        return extrasFor(media, id);
      }),
    });
    const db = fakeRecsDb({ extrasTodo: { "": Array.from({ length: 80 }, (_, i) => todo(i + 1)) } });
    const r = await handleRecsNightly(
      { tmdb, db, embedder: null, now: c.now, budgetMs: 30_000 },
      { hop: 5, poolPage: TOTAL_PAGES },
    );
    // Requests are not started once the budget is spent, even inside a batch: 30 of the first 40.
    expect(tmdb.extras).toHaveBeenCalledTimes(30);
    expect(r.done.extras).toBe(30);
    expect(r.next).toEqual({ hop: 6, poolPage: TOTAL_PAGES });
  });

  it("chain stops when every pool page in the run failed", async () => {
    const c = clock();
    // TMDB is down: every list page fails, slowly enough that the budget runs out in the pool step.
    const tmdb = workingTmdb({
      list: vi.fn(async () => {
        c.advance(1_000);
        throw new TmdbError(503, "down");
      }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsNightly(
      { tmdb, db: fakeRecsDb(), embedder: null, now: c.now, budgetMs: 5_000 },
      { hop: 0, poolPage: 0 },
    );
    warn.mockRestore();
    expect(tmdb.list).toHaveBeenCalledTimes(8);
    expect(r.next).toBeNull();
  });

  it("chain stops at hop 40", async () => {
    const run = (hop: number) => {
      const c = clock();
      const tmdb = workingTmdb({
        list: vi.fn(async () => {
          c.advance(1_000);
          return [];
        }),
      });
      return handleRecsNightly(
        { tmdb, db: fakeRecsDb(), embedder: null, now: c.now, budgetMs: 5_000 },
        { hop, poolPage: 0 },
      );
    };
    expect((await run(38)).next).toEqual({ hop: 39, poolPage: 8 });
    // Hop 39 is the 40th run of the night: it never hands on.
    expect((await run(39)).next).toBeNull();
  });
});

describe("handleRecsKick", () => {
  it("kick is refused within 10 minutes", async () => {
    const db = fakeRecsDb({ claimKick: false, extrasTodo: { u1: [todo(1)] } });
    const tmdb = workingTmdb();
    const embedder = fakeEmbedder();
    const r = await handleRecsKick({ tmdb, db, embedder, now: () => 0, budgetMs: 100_000 }, "u1");
    expect(r).toEqual({ status: 429, body: { state: "recent" } });
    expect(db.names()).toEqual(["claimKick"]);
    expect(tmdb.extras).not.toHaveBeenCalled();
    expect(embedder.embed).not.toHaveBeenCalled();
  });

  it("kick builds only the caller", async () => {
    const db = fakeRecsDb({
      extrasTodo: { u1: [todo(1), todo(2, "tv")], "": [todo(99)] },
      fingerprintTodo: { u1: [{ titleId: 1, text: "One" }], "": [{ titleId: 99, text: "Other" }] },
      usersToBuild: ["u2"],
    });
    const tmdb = workingTmdb();
    const embedder = fakeEmbedder();
    const r = await handleRecsKick({ tmdb, db, embedder, now: () => 0, budgetMs: 100_000 }, "u1");

    expect(r).toEqual({ status: 200, body: { state: "built", built: 12 } });
    expect(db.claimKick.mock.calls).toEqual([["u1"]]);
    expect(db.extrasTodo.mock.calls).toEqual([[30, "u1"]]);
    expect(db.fingerprintTodo.mock.calls).toEqual([[100, "u1"]]);
    expect(db.build.mock.calls).toEqual([["u1"]]);
    expect(db.usersToBuild).not.toHaveBeenCalled();
    expect(db.poolAdd).not.toHaveBeenCalled();
    expect(tmdb.list).not.toHaveBeenCalled();
    expect(tmdb.extras).toHaveBeenCalledTimes(2);
    expect(tmdb.extras).toHaveBeenCalledWith("tv", 2);
    expect(embedder.embed).toHaveBeenCalledWith(["One"]);
    expect(db.names().at(-1)).toBe("build");
  });

  it("kick still builds when TMDB and OpenAI fail", async () => {
    const db = fakeRecsDb({
      extrasTodo: { u1: [todo(1)] },
      fingerprintTodo: { u1: [{ titleId: 1, text: "One" }] },
    });
    const tmdb = workingTmdb({ extras: vi.fn(async () => Promise.reject(new TmdbError(500, "boom"))) });
    const embedder = fakeEmbedder(async () => {
      throw new EmbedError(401, "bad key");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await handleRecsKick({ tmdb, db, embedder, now: () => 0, budgetMs: 100_000 }, "u1");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(r).toEqual({ status: 200, body: { state: "built", built: 12 } });
    expect(db.upsertExtras).not.toHaveBeenCalled();
    expect(db.storeFingerprints).not.toHaveBeenCalled();
  });

  it("kick stops TMDB after 60 seconds, skips fingerprints, and still builds", async () => {
    const c = clock();
    // Each TMDB answer takes 20 s: requests start at 0, 20 and 40 s; none after 60 s.
    const tmdb = workingTmdb({
      extras: vi.fn(async (media: MediaType, id: number) => {
        c.advance(20_000);
        return extrasFor(media, id);
      }),
    });
    const db = fakeRecsDb({
      extrasTodo: { u1: Array.from({ length: 10 }, (_, i) => todo(i + 1)) },
      fingerprintTodo: { u1: [{ titleId: 1, text: "One" }] },
    });
    const embedder = fakeEmbedder();
    const r = await handleRecsKick({ tmdb, db, embedder, now: c.now, budgetMs: 140_000 }, "u1");
    expect(tmdb.extras).toHaveBeenCalledTimes(3);
    expect(db.upsertExtras.mock.calls[0]![0]).toHaveLength(3);
    expect(db.fingerprintTodo).not.toHaveBeenCalled();
    expect(embedder.embed).not.toHaveBeenCalled();
    expect(r).toEqual({ status: 200, body: { state: "built", built: 12 } });
  });

  it("kick skips TMDB and OpenAI when they are not set up", async () => {
    const db = fakeRecsDb({ extrasTodo: { u1: [todo(1)] } });
    const r = await handleRecsKick({ tmdb: null, db, embedder: null, now: () => 0, budgetMs: 100_000 }, "u1");
    expect(r).toEqual({ status: 200, body: { state: "built", built: 12 } });
    expect(db.names()).toEqual(["claimKick", "build"]);
  });
});

describe("extrasRow", () => {
  it("makes a clean row from TMDB text with NUL and a lone surrogate", async () => {
    const tmdb = createTmdb({
      token: "t",
      fetch: (async () =>
        new Response(
          JSON.stringify({
            id: 5,
            title: "Odd",
            release_date: "2001-01-01",
            overview: "Bad\u0000 text\uD800 here",
            keywords: { keywords: [{ id: 1, name: "nul\u0000l" }] },
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    });
    const e = await tmdb.extras("movie", 5);
    const row = extrasRow(9, e!);
    expect(row.fingerprint_text).toBe("Odd (2001)\nMovie\nKeywords: null\nBad text here");
    expect(row.keywords).toEqual(["null"]);
    // Postgres jsonb rejects \u0000 and lone surrogates; none may be left anywhere in the row.
    expect(JSON.stringify(row)).not.toMatch(/\\u0000|\\ud[89ab]/i);
  });
});

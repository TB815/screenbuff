import { describe, expect, it, vi } from "vitest";
import movie from "../../fixtures/movie.json";
import person from "../../fixtures/person.json";
import tv from "../../fixtures/tv.json";
import simpsons from "../../fixtures/tv-36-seasons.json";
import { mapMovie, mapPersonCredits } from "../map.ts";
import { createTmdb, TmdbError } from "../tmdb.ts";
import type { CatalogStub } from "../types.ts";
import { handleCatalog } from "./catalog.ts";
import type { LocalSearchRow } from "./db.ts";
import { daysAgo, fakeDb, fakeTmdb } from "./fakes.ts";

const NOW = new Date("2026-11-25T12:00:00Z");
const now = () => NOW;

const local = (over: Partial<LocalSearchRow>): LocalSearchRow => ({
  kind: "title",
  id: 1,
  media_type: "tv",
  tmdb_id: 1,
  name: "x",
  year: null,
  image_path: null,
  score: 0.9,
  ...over,
});
const stub = (over: Partial<CatalogStub>): CatalogStub => ({
  kind: "title",
  media_type: "movie",
  tmdb_id: 1,
  name: "x",
  poster_path: null,
  release_date: null,
  popularity: 1,
  ...over,
});

describe("handleCatalog ensure_title", () => {
  it("ensure_title_uses_fresh_cache", async () => {
    const db = fakeDb({
      titles: { "movie:693134": { id: 7, details_synced_at: daysAgo(NOW, 2) } },
    });
    const tmdb = fakeTmdb();
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 693134 },
      { tmdb, db, now },
    );
    expect(res).toEqual({ status: 200, body: { status: "ok", title_id: 7 } });
    expect(tmdb.movie).not.toHaveBeenCalled();
    expect(db.upsertTitle).not.toHaveBeenCalled();
  });

  it("refreshes a stale row from TMDB", async () => {
    const db = fakeDb({
      titles: { "movie:693134": { id: 7, details_synced_at: daysAgo(NOW, 8) } },
    });
    const tmdb = fakeTmdb({ movie: vi.fn(async () => mapMovie(movie)) });
    db.upsertTitle.mockResolvedValueOnce(7);
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 693134 },
      { tmdb, db, now },
    );
    expect(res.body).toEqual({ status: "ok", title_id: 7 });
    expect(tmdb.movie).toHaveBeenCalledWith(693134);
    expect(db.upsertTitle).toHaveBeenCalledTimes(1);
  });

  it("ensureTitle stores availability after the title", async () => {
    const db = fakeDb();
    const bundle = { ...mapMovie(movie), availability: [{ provider_id: 8, provider_name: "Netflix", kind: "stream" as const, display_priority: 1 }] };
    const tmdb = fakeTmdb({ movie: vi.fn(async () => bundle) });
    db.upsertTitle.mockResolvedValueOnce(7);
    const res = await handleCatalog({ action: "ensure_title", media_type: "movie", tmdb_id: 693134 }, { tmdb, db, now });
    expect(res.body).toEqual({ status: "ok", title_id: 7 });
    expect(db.setAvailability).toHaveBeenCalledWith(7, bundle.availability);
    expect(db.upsertTitle.mock.invocationCallOrder[0]).toBeLessThan(db.setAvailability.mock.invocationCallOrder[0]!);
  });

  it("keeps availability when the response had no where-to-watch part", async () => {
    const db = fakeDb();
    const tmdb = fakeTmdb({ movie: vi.fn(async () => ({ ...mapMovie(movie), availability: null })) });
    db.upsertTitle.mockResolvedValueOnce(7);
    const res = await handleCatalog({ action: "ensure_title", media_type: "movie", tmdb_id: 693134 }, { tmdb, db, now });
    expect(res.body).toEqual({ status: "ok", title_id: 7 });
    expect(db.setAvailability).not.toHaveBeenCalled();
  });

  it("keeps availability when TMDB fails", async () => {
    const db = fakeDb({ titles: { "movie:693134": { id: 7, details_synced_at: daysAgo(NOW, 30) } } });
    const tmdb = fakeTmdb({ movie: vi.fn(async () => Promise.reject(new TmdbError(500, "boom"))) });
    const res = await handleCatalog({ action: "ensure_title", media_type: "movie", tmdb_id: 693134 }, { tmdb, db, now });
    expect(res.body).toEqual({ status: "ok", title_id: 7 });
    expect(db.setAvailability).not.toHaveBeenCalled();
  });

  it("availability failure doesn't fail the page", async () => {
    const db = fakeDb();
    const tmdb = fakeTmdb({ movie: vi.fn(async () => ({ ...mapMovie(movie), availability: [] })) });
    db.upsertTitle.mockResolvedValueOnce(7);
    db.setAvailability.mockRejectedValueOnce(new Error("db down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await handleCatalog({ action: "ensure_title", media_type: "movie", tmdb_id: 693134 }, { tmdb, db, now });
    expect(res.body).toEqual({ status: "ok", title_id: 7 });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("ensure_title_serves_cache_when_tmdb_fails", async () => {
    const db = fakeDb({ titles: { "tv:1396": { id: 9, details_synced_at: daysAgo(NOW, 30) } } });
    const tmdb = fakeTmdb({ show: vi.fn(async () => Promise.reject(new TmdbError(500, "boom"))) });
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "tv", tmdb_id: 1396 },
      { tmdb, db, now },
    );
    expect(res).toEqual({ status: 200, body: { status: "ok", title_id: 9 } });
  });

  it("serves a stale row when TMDB never answers", async () => {
    const db = fakeDb({
      titles: { "movie:693134": { id: 7, details_synced_at: daysAgo(NOW, 30) } },
    });
    const hanging = vi.fn(() => new Promise<Response>(() => {}));
    const tmdb = createTmdb({
      token: "t",
      fetch: hanging as unknown as typeof fetch,
      timeoutMs: 20,
    });
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 693134 },
      { tmdb, db, now },
    );
    expect(res).toEqual({ status: 200, body: { status: "ok", title_id: 7 } });
    expect(hanging).toHaveBeenCalled();
  });

  it("serves a stub row (never synced) when TMDB fails", async () => {
    const db = fakeDb({ titles: { "tv:1396": { id: 9, details_synced_at: null } } });
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "tv", tmdb_id: 1396 },
      { tmdb: fakeTmdb(), db, now },
    );
    expect(res.body).toEqual({ status: "ok", title_id: 9 });
  });

  it("ensure_title_unknown_when_tmdb_fails", async () => {
    const db = fakeDb();
    const tmdb = fakeTmdb({ movie: vi.fn(async () => Promise.reject(new TmdbError(500, "boom"))) });
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 5 },
      { tmdb, db, now },
    );
    expect(res).toEqual({ status: 200, body: { status: "unavailable" } });
  });

  it("ensure_title_not_found", async () => {
    const db = fakeDb();
    const tmdb = fakeTmdb({ movie: vi.fn(async () => Promise.reject(new TmdbError(404, "nope"))) });
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 5 },
      { tmdb, db, now },
    );
    expect(res).toEqual({ status: 200, body: { status: "not_found" } });
    expect(db.upsertTitle).not.toHaveBeenCalled();
  });

  it("treats an adult title (catalog_upsert returns null) as not found", async () => {
    const db = fakeDb();
    db.upsertTitle.mockResolvedValueOnce(null);
    const tmdb = fakeTmdb({ movie: vi.fn(async () => mapMovie(movie)) });
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 5 },
      { tmdb, db, now },
    );
    expect(res.body).toEqual({ status: "not_found" });
  });

  it("works from local data only without a token", async () => {
    const db = fakeDb({
      titles: { "movie:900000001": { id: 3, details_synced_at: daysAgo(NOW, 100) } },
    });
    const hit = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 900000001 },
      { tmdb: null, db, now },
    );
    expect(hit.body).toEqual({ status: "ok", title_id: 3 });
    const miss = await handleCatalog(
      { action: "ensure_title", media_type: "movie", tmdb_id: 4 },
      { tmdb: null, db, now },
    );
    expect(miss.body).toEqual({ status: "unavailable" });
  });

  it("ensure_long_show_gets_every_season", async () => {
    const seasons = simpsons.seasons;
    let seasonBatches = 0;
    const fetchFn = vi.fn(async (input: string) => {
      const append = new URL(input).searchParams.get("append_to_response") ?? "";
      if (!append.includes("season/")) return Response.json({ ...tv, id: simpsons.id, seasons });
      seasonBatches++;
      const body: Record<string, unknown> = {};
      for (const key of append.split(",")) {
        const n = Number(key.replace("season/", ""));
        body[key] = {
          season_number: n,
          episodes: [{ id: 50_000 + n, season_number: n, episode_number: 1, name: `S${n}E1` }],
        };
      }
      return Response.json(body);
    });
    const tmdb = createTmdb({ token: "t", fetch: fetchFn as unknown as typeof fetch });
    const db = fakeDb();
    const res = await handleCatalog(
      { action: "ensure_title", media_type: "tv", tmdb_id: simpsons.id },
      { tmdb, db, now },
    );
    expect(res.body).toMatchObject({ status: "ok" });
    expect(seasonBatches).toBe(2);
    const bundle = db.upsertTitle.mock.calls[0]![0];
    expect(bundle.seasons).toHaveLength(seasons.length);
    expect(bundle.episodes).toHaveLength(seasons.length);
  });
});

describe("handleCatalog ensure_person", () => {
  it("returns a freshly synced person without calling TMDB", async () => {
    const db = fakeDb({ people: { 17419: { id: 44, details_synced_at: daysAgo(NOW, 1) } } });
    const tmdb = fakeTmdb();
    const res = await handleCatalog({ action: "ensure_person", tmdb_id: 17419 }, { tmdb, db, now });
    expect(res).toEqual({ status: 200, body: { status: "ok", person_id: 44 } });
    expect(tmdb.person).not.toHaveBeenCalled();
  });

  it("upserts the person with their filmography", async () => {
    const db = fakeDb();
    db.upsertPerson.mockResolvedValueOnce(45);
    const mapped = mapPersonCredits(person);
    const tmdb = fakeTmdb({ person: vi.fn(async () => mapped) });
    const res = await handleCatalog({ action: "ensure_person", tmdb_id: 17419 }, { tmdb, db, now });
    expect(res.body).toEqual({ status: "ok", person_id: 45 });
    expect(db.upsertPerson).toHaveBeenCalledWith(mapped);
  });

  it("treats an adult person (catalog_upsert_person returns null) as not found", async () => {
    const db = fakeDb();
    db.upsertPerson.mockResolvedValueOnce(null);
    const mapped = mapPersonCredits({ ...person, adult: true });
    const tmdb = fakeTmdb({ person: vi.fn(async () => mapped) });
    const res = await handleCatalog({ action: "ensure_person", tmdb_id: 17419 }, { tmdb, db, now });
    expect(res).toEqual({ status: 200, body: { status: "not_found" } });
    expect(db.upsertPerson).toHaveBeenCalledWith(
      expect.objectContaining({ person: expect.objectContaining({ adult: true }) }),
    );
  });

  it("handles TMDB failures like ensure_title", async () => {
    const stale = fakeDb({ people: { 17419: { id: 44, details_synced_at: null } } });
    const failing = fakeTmdb();
    expect(
      (
        await handleCatalog(
          { action: "ensure_person", tmdb_id: 17419 },
          { tmdb: failing, db: stale, now },
        )
      ).body,
    ).toEqual({ status: "ok", person_id: 44 });
    expect(
      (
        await handleCatalog(
          { action: "ensure_person", tmdb_id: 17419 },
          { tmdb: failing, db: fakeDb(), now },
        )
      ).body,
    ).toEqual({ status: "unavailable" });
    const gone = fakeTmdb({
      person: vi.fn(async () => Promise.reject(new TmdbError(404, "nope"))),
    });
    expect(
      (
        await handleCatalog(
          { action: "ensure_person", tmdb_id: 17419 },
          { tmdb: gone, db: fakeDb(), now },
        )
      ).body,
    ).toEqual({ status: "not_found" });
  });
});

describe("handleCatalog search", () => {
  it("search_merges_without_duplicates", async () => {
    const db = fakeDb({
      search: [
        local({
          kind: "title",
          media_type: "tv",
          tmdb_id: 1396,
          name: "Breaking Bad",
          year: 2008,
          score: 0.95,
        }),
        local({
          kind: "person",
          media_type: null,
          tmdb_id: 17419,
          name: "Bryan Cranston",
          score: 0.5,
        }),
      ],
    });
    const tmdbStubs = [
      stub({ media_type: "tv", tmdb_id: 1396, name: "Breaking Bad", release_date: "2008-01-20" }),
      stub({
        media_type: "tv",
        tmdb_id: 34541,
        name: "Breaking In",
        release_date: "2011-04-06",
        poster_path: "/bi.jpg",
      }),
      stub({ media_type: "movie", tmdb_id: 1396, name: "Same id, other type" }),
      stub({ media_type: "tv", tmdb_id: 16377, name: "Breaking Point" }),
      stub({
        kind: "person",
        media_type: undefined,
        tmdb_id: 99,
        name: "Someone",
        poster_path: "/p.jpg",
      }),
    ];
    const tmdb = fakeTmdb({ searchMulti: vi.fn(async () => tmdbStubs) });
    const res = await handleCatalog({ action: "search", q: "breaking" }, { tmdb, db, now });
    const results = (res.body as { results: { name: string }[] }).results;
    expect(results.map((r) => r.name)).toEqual([
      "Breaking Bad",
      "Bryan Cranston",
      "Breaking In",
      "Same id, other type",
      "Breaking Point",
      "Someone",
    ]);
    expect(results[2]).toEqual({
      kind: "title",
      media_type: "tv",
      tmdb_id: 34541,
      name: "Breaking In",
      year: 2011,
      image_path: "/bi.jpg",
    });
    expect(results[1]).toEqual({
      kind: "person",
      tmdb_id: 17419,
      name: "Bryan Cranston",
      year: null,
      image_path: null,
    });
    expect(db.searchCatalog).toHaveBeenCalledWith("breaking", 20);
    expect(db.upsertStubs).toHaveBeenCalledWith(tmdbStubs);
  });

  it("skips TMDB when there are 8 strong local results", async () => {
    const db = fakeDb({
      search: Array.from({ length: 8 }, (_, i) => local({ tmdb_id: i + 1, score: 0.4 })),
    });
    const tmdb = fakeTmdb();
    const res = await handleCatalog({ action: "search", q: "harbor" }, { tmdb, db, now });
    expect((res.body as { results: unknown[] }).results).toHaveLength(8);
    expect(tmdb.searchMulti).not.toHaveBeenCalled();
  });

  it("caps merged results at 20", async () => {
    const db = fakeDb({
      search: Array.from({ length: 15 }, (_, i) => local({ tmdb_id: i + 1, score: 0.2 })),
    });
    const tmdb = fakeTmdb({
      searchMulti: vi.fn(async () =>
        Array.from({ length: 20 }, (_, i) => stub({ tmdb_id: 100 + i })),
      ),
    });
    const res = await handleCatalog({ action: "search", q: "harbor" }, { tmdb, db, now });
    expect((res.body as { results: unknown[] }).results).toHaveLength(20);
  });

  it("search_local_only_without_token", async () => {
    const db = fakeDb({
      search: [local({ name: "Harbor Lights", tmdb_id: 900000002, score: 0.3 })],
    });
    const res = await handleCatalog({ action: "search", q: "harbor" }, { tmdb: null, db, now });
    expect(res.status).toBe(200);
    expect((res.body as { results: { name: string }[] }).results.map((r) => r.name)).toEqual([
      "Harbor Lights",
    ]);
    expect(db.upsertStubs).not.toHaveBeenCalled();
  });

  it("falls back to local results when TMDB search fails", async () => {
    const db = fakeDb({ search: [local({ name: "Harbor Lights", score: 0.3 })] });
    const res = await handleCatalog(
      { action: "search", q: "harbor" },
      { tmdb: fakeTmdb(), db, now },
    );
    expect((res.body as { results: unknown[] }).results).toHaveLength(1);
  });

  it("returns nothing for a blank or overlong query", async () => {
    const db = fakeDb({ search: [local({})] });
    for (const q of ["", "   ", "x".repeat(101)]) {
      const res = await handleCatalog({ action: "search", q }, { tmdb: fakeTmdb(), db, now });
      expect(res).toEqual({ status: 200, body: { results: [] } });
    }
    expect(db.searchCatalog).not.toHaveBeenCalled();
  });
});

describe("handleCatalog bad input", () => {
  const bad = { status: 400, body: { error: "bad_request" } };
  it("bad_request_on_negative_id", async () => {
    const db = fakeDb();
    expect(
      await handleCatalog(
        { action: "ensure_title", media_type: "movie", tmdb_id: -1 },
        { tmdb: null, db, now },
      ),
    ).toEqual(bad);
  });

  it.each([
    null,
    "search",
    {},
    { action: "nope" },
    { action: "search" },
    { action: "search", q: 5 },
    { action: "ensure_title", media_type: "book", tmdb_id: 1 },
    { action: "ensure_title", media_type: "movie", tmdb_id: 1.5 },
    { action: "ensure_title", media_type: "movie", tmdb_id: 0 },
    { action: "ensure_title", media_type: "movie", tmdb_id: "1" },
    { action: "ensure_title", media_type: "movie", tmdb_id: 2 ** 31 },
    { action: "ensure_person", tmdb_id: -3 },
  ])("rejects %j", async (req) => {
    expect(await handleCatalog(req, { tmdb: null, db: fakeDb(), now })).toEqual(bad);
  });
});

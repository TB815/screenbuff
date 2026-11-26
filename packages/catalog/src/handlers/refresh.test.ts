import { describe, expect, it, vi } from "vitest";
import { TmdbError } from "../tmdb.ts";
import type { CatalogStub, ProviderRow } from "../types.ts";
import { fakeDb, fakeTmdb } from "./fakes.ts";
import { REFRESH_LISTS, handleRefresh, secretsMatch } from "./refresh.ts";

const stub = (tmdb_id: number): CatalogStub => ({
  kind: "title",
  media_type: "movie",
  tmdb_id,
  name: `T${tmdb_id}`,
  poster_path: null,
  release_date: null,
  popularity: 1,
});
const provider = (id: number): ProviderRow => ({
  id,
  name: `P${id}`,
  logo_path: null,
  display_priority: id,
});

describe("handleRefresh", () => {
  it("refresh_rejects_bad_secret", async () => {
    const tmdb = fakeTmdb();
    const db = fakeDb();
    for (const provided of [null, "", "wrong", "s3cret!"]) {
      const res = await handleRefresh({
        tmdb,
        db,
        expectedSecret: "s3cret",
        providedSecret: provided,
      });
      expect(res).toEqual({ status: 401, body: { error: "unauthorized" } });
    }
    expect(tmdb.list).not.toHaveBeenCalled();
  });

  it("rejects every caller when no secret is configured", async () => {
    for (const expectedSecret of [undefined, ""]) {
      const res = await handleRefresh({
        tmdb: fakeTmdb(),
        db: fakeDb(),
        expectedSecret,
        providedSecret: "",
      });
      expect(res.status).toBe(401);
    }
  });

  it("returns 503 without a TMDB token", async () => {
    const res = await handleRefresh({
      tmdb: null,
      db: fakeDb(),
      expectedSecret: "s",
      providedSecret: "s",
    });
    expect(res).toEqual({ status: 503, body: { error: "tmdb_unavailable" } });
  });

  it("loads pages 1-3 of every list with region=US, replaces lists in order, refreshes providers", async () => {
    let active = 0;
    let maxActive = 0;
    const track = async <T>(value: T): Promise<T> => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 1));
      active--;
      return value;
    };
    const tmdb = fakeTmdb({
      // Page 2 repeats one title from page 1, which must appear only once in the list.
      list: vi.fn((path: string, page: number) =>
        track(page === 2 ? [stub(page * 10), stub(10)] : [stub(page * 10), stub(page * 10 + 1)]),
      ),
      providers: vi.fn((media?: "movie" | "tv") =>
        track(media === "tv" ? [provider(1), provider(3)] : [provider(1), provider(2)]),
      ),
    });
    const db = fakeDb();
    // Use the TMDB id as the database id so the list contents are easy to read.
    db.upsertStubs.mockImplementation(async (stubs) => stubs.map((s) => s.tmdb_id));
    const res = await handleRefresh({
      tmdb,
      db,
      expectedSecret: "s3cret",
      providedSecret: "s3cret",
    });

    expect(res).toEqual({ status: 200, body: { lists: 6, providers: 3, failed: [] } });
    expect(tmdb.list).toHaveBeenCalledTimes(18);
    for (const { path } of REFRESH_LISTS) {
      for (const page of [1, 2, 3])
        expect(tmdb.list).toHaveBeenCalledWith(path, page, { region: "US" });
    }
    expect(maxActive).toBeLessThanOrEqual(4);
    expect(maxActive).toBeGreaterThan(1);
    expect(db.replaceList.mock.calls.map((c) => c[0])).toEqual([
      "trending_week",
      "now_playing",
      "upcoming",
      "on_the_air",
      "popular_movies",
      "popular_tv",
    ]);
    expect(db.lists.get("trending_week")).toEqual([10, 11, 20, 30, 31]);
    expect(db.upsertProviders).toHaveBeenCalledWith([provider(1), provider(2), provider(3)]);
  });

  it("keeps a list as it was when one of its pages fails, and reports it", async () => {
    const tmdb = fakeTmdb({
      list: vi.fn(async (path: string, page: number) => {
        if (path === "/movie/upcoming" && page === 3) throw new TmdbError(500, "boom");
        return [stub(page)];
      }),
      providers: vi.fn(async () => [provider(1)]),
    });
    const db = fakeDb();
    const res = await handleRefresh({ tmdb, db, expectedSecret: "s", providedSecret: "s" });
    expect(res).toEqual({ status: 502, body: { lists: 5, providers: 1, failed: ["upcoming"] } });
    expect(db.replaceList.mock.calls.map((c) => c[0])).not.toContain("upcoming");
  });
});

describe("secretsMatch", () => {
  it("compares whole strings", () => {
    expect(secretsMatch("abc", "abc")).toBe(true);
    expect(secretsMatch("abc", "abd")).toBe(false);
    expect(secretsMatch("abc", "ab")).toBe(false);
    expect(secretsMatch("abc", "abcd")).toBe(false);
    expect(secretsMatch("é", "é")).toBe(true);
  });
});

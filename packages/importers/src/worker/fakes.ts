// Test doubles for the worker tests: an in-memory ImportDb, a catalog that knows a few titles, and
// a Tmdb whose every method fails unless a test replaces it. Not exported from the package.
import { vi } from "vitest";
import { TmdbError, type CatalogDb, type CatalogDeps, type Tmdb } from "@screenbuff/catalog";
import type { ImportItem, TitleRef } from "../types.ts";
import type { ApplyResult, ImportDb, MatchDeps, PendingItem, WorkerDeps } from "./deps.ts";

export function fakeTmdb(overrides: Partial<Tmdb> = {}): Tmdb {
  const fail = async () => {
    throw new TmdbError(500, "fake TMDB: not stubbed");
  };
  return {
    movie: vi.fn(fail),
    show: vi.fn(fail),
    person: vi.fn(fail),
    searchMulti: vi.fn(fail),
    findByImdb: vi.fn(fail),
    searchMovie: vi.fn(fail),
    searchShow: vi.fn(fail),
    list: vi.fn(fail),
    providers: vi.fn(fail),
    extras: vi.fn(fail),
    ...overrides,
  };
}

/** Every Tmdb method that was called, by name. */
export function tmdbCalls(tmdb: Tmdb): string[] {
  return Object.entries(tmdb)
    .filter(([, fn]) => vi.isMockFunction(fn) && fn.mock.calls.length > 0)
    .map(([name]) => name);
}

/**
 * A catalog where `known` titles ("movie:603" → our id) are already stored and fresh. Anything else
 * is stored (with a new id) when TMDB returns it.
 */
export function fakeCatalog(tmdb: Tmdb | null, known: Record<string, number> = {}): CatalogDeps {
  let nextId = 5000;
  const titles = new Map(Object.entries(known));
  const db: CatalogDb = {
    searchCatalog: vi.fn(async () => []),
    findTitle: vi.fn(async (media, tmdbId) => {
      const id = titles.get(`${media}:${tmdbId}`);
      return id === undefined ? null : { id, details_synced_at: new Date().toISOString() };
    }),
    findPerson: vi.fn(async () => null),
    upsertTitle: vi.fn(async (bundle) => {
      const id = nextId++;
      titles.set(`${bundle.title.media_type}:${bundle.title.tmdb_id}`, id);
      return id;
    }),
    upsertStubs: vi.fn(async () => []),
    upsertPerson: vi.fn(async () => null),
    replaceList: vi.fn(async () => {}),
    upsertProviders: vi.fn(async () => {}),
    setAvailability: vi.fn(async () => {}),
  };
  return { tmdb, db, now: () => new Date() };
}

/** A bundle as Tmdb.movie/show would return it; only the title part matters to the worker. */
export function bundleFor(media: "movie" | "tv", tmdbId: number) {
  return {
    title: { media_type: media, tmdb_id: tmdbId } as never,
    seasons: [],
    episodes: [],
    people: [],
    credits: [],
    availability: [],
  };
}

export type LocalTitle = {
  id: number;
  tmdbId: number;
  media: "movie" | "tv";
  name: string;
  year: number;
};

type FakeItem = PendingItem & {
  status: "pending" | "applied" | "skipped" | "unmatched" | "failed";
  reason: string | null;
  applyCount: number;
  attempts: number;
};

export function fakeImportDb(
  opts: {
    items?: ImportItem[];
    local?: LocalTitle[];
    cache?: Record<string, number>;
    /** Decides what apply does with an item; default: applied. */
    applyAs?: (item: ImportItem, titleId: number) => ApplyResult;
  } = {},
) {
  const state = { id: 1, status: "queued" as string, leased: false, delay: 0 };
  const items: FakeItem[] = (opts.items ?? []).map((payload, i) => ({
    id: i + 1,
    payload,
    titleId: null,
    status: "pending",
    reason: null,
    applyCount: 0,
    attempts: 0,
  }));
  const cache = new Map(Object.entries(opts.cache ?? {}));
  const norm = (s: string) => s.toLowerCase();

  const db = {
    state,
    items,
    cache,
    claim: vi.fn<ImportDb["claim"]>(async (jobId) => {
      if (jobId !== null && jobId !== state.id) return null;
      if (state.status === "queued" || (state.status === "running" && !state.leased)) {
        state.status = "running";
        state.leased = true;
        return state.id;
      }
      return null;
    }),
    job: vi.fn<ImportDb["job"]>(async (jobId) =>
      jobId === state.id
        ? { id: state.id, userId: "u1", source: "letterboxd", status: state.status, lists: [] }
        : null,
    ),
    pendingItems: vi.fn<ImportDb["pendingItems"]>(async (_jobId, limit, afterId) =>
      items
        .filter((i) => i.status === "pending" && i.id > afterId)
        .slice(0, limit)
        .map(({ id, payload, titleId }) => ({ id, payload, titleId })),
    ),
    cachedMatch: vi.fn<ImportDb["cachedMatch"]>(async (key) => cache.get(key) ?? null),
    saveMatch: vi.fn<ImportDb["saveMatch"]>(async (key, titleId) => {
      cache.set(key, titleId);
    }),
    localTitle: vi.fn<ImportDb["localTitle"]>(async (media, name, year) => {
      const hit = (opts.local ?? []).find(
        (t) =>
          t.media === media &&
          norm(t.name) === norm(name) &&
          (year === null || Math.abs(t.year - year) <= 1),
      );
      return hit ? { id: hit.id, tmdbId: hit.tmdbId } : null;
    }),
    apply: vi.fn<ImportDb["apply"]>(async (itemId, titleId) => {
      const item = items.find((i) => i.id === itemId);
      if (!item || item.status !== "pending") return { status: "gone" };
      if (state.status === "cancelled") throw new Error("apply_import_item: import_cancelled");
      item.applyCount++;
      const r = opts.applyAs?.(item.payload, titleId) ?? { status: "applied" };
      if (r.status !== "gone") {
        item.status = r.status;
        item.reason = r.reason ?? null;
        item.titleId = titleId;
      }
      return r;
    }),
    deferItem: vi.fn<ImportDb["deferItem"]>(async (itemId, reason) => {
      const item = items.find((i) => i.id === itemId);
      if (!item || item.status !== "pending") return "gone";
      item.attempts++;
      item.reason = reason;
      if (item.attempts >= 3) item.status = "failed";
      return item.status === "failed" ? "failed" : "pending";
    }),
    setItem: vi.fn<ImportDb["setItem"]>(async (itemId, status, fields) => {
      const item = items.find((i) => i.id === itemId);
      if (item && item.status === "pending") {
        item.status = status;
        item.reason = fields?.reason ?? null;
      }
    }),
    finishIfDone: vi.fn<ImportDb["finishIfDone"]>(async () => {
      if (state.status !== "running") return "done";
      if (items.some((i) => i.status === "pending")) return "more";
      state.status = "done";
      state.leased = false;
      return "done";
    }),
    release: vi.fn<ImportDb["release"]>(async (_jobId, delaySeconds = 0) => {
      // A delayed release keeps the job leased until a test lets the wait run out.
      state.leased = delaySeconds > 0;
      state.delay = delaySeconds;
    }),
    counts() {
      const count = (s: FakeItem["status"]) => items.filter((i) => i.status === s).length;
      return {
        applied: count("applied"),
        skipped: count("skipped"),
        unmatched: count("unmatched"),
        failed: count("failed"),
        pending: count("pending"),
      };
    },
  } satisfies ImportDb & Record<string, unknown>;
  return db;
}

export function matchDeps(
  opts: { tmdb?: Tmdb | null; db?: ImportDb; known?: Record<string, number> } = {},
): MatchDeps {
  const tmdb = opts.tmdb === undefined ? fakeTmdb() : opts.tmdb;
  return { tmdb, db: opts.db ?? fakeImportDb(), catalog: fakeCatalog(tmdb, opts.known) };
}

export function workerDeps(db: ImportDb, tmdb: Tmdb | null, clock: () => number): WorkerDeps {
  return { tmdb, db, catalog: fakeCatalog(tmdb), clock };
}

export const movie = (
  name: string,
  year: number | null,
  extra: Partial<TitleRef> = {},
): TitleRef => ({
  media: "movie",
  name,
  year,
  ...extra,
});

export function logItem(ref: string, title: TitleRef): ImportItem {
  return {
    kind: "log",
    ref,
    title,
    watchedOn: "2026-03-01",
    dated: true,
    rating: 4,
    review: null,
    rewatch: false,
    liked: false,
  };
}

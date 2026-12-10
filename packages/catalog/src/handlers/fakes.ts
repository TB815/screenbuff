// Test doubles for the handler tests: an in-memory CatalogDb and a Tmdb whose every method fails
// unless a test replaces it.
import { vi } from "vitest";
import { TmdbError, type Tmdb } from "../tmdb.ts";
import type { CatalogDb, LocalSearchRow, SyncRow } from "./db.ts";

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
    ...overrides,
  };
}

export function fakeDb(
  opts: {
    titles?: Record<string, SyncRow>;
    people?: Record<number, SyncRow>;
    search?: LocalSearchRow[];
  } = {},
) {
  let nextId = 1000;
  const lists = new Map<string, number[]>();
  const db = {
    lists,
    searchCatalog: vi.fn<CatalogDb["searchCatalog"]>(async () => opts.search ?? []),
    findTitle: vi.fn<CatalogDb["findTitle"]>(
      async (media, tmdbId) => opts.titles?.[`${media}:${tmdbId}`] ?? null,
    ),
    findPerson: vi.fn<CatalogDb["findPerson"]>(async (tmdbId) => opts.people?.[tmdbId] ?? null),
    upsertTitle: vi.fn<CatalogDb["upsertTitle"]>(async () => nextId++),
    upsertStubs: vi.fn<CatalogDb["upsertStubs"]>(async (stubs) => stubs.map(() => nextId++)),
    upsertPerson: vi.fn<CatalogDb["upsertPerson"]>(async () => nextId++),
    replaceList: vi.fn<CatalogDb["replaceList"]>(async (key, ids) => {
      lists.set(key, ids);
    }),
    upsertProviders: vi.fn<CatalogDb["upsertProviders"]>(async () => {}),
  } satisfies CatalogDb & { lists: Map<string, number[]> };
  return db;
}

export const daysAgo = (now: Date, days: number) =>
  new Date(now.getTime() - days * 86_400_000).toISOString();

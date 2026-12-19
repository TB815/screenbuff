// Test doubles for the handler tests: an in-memory CatalogDb, RecsDb and BillingDb, and a Tmdb whose
// every method fails unless a test replaces it.
import { vi } from "vitest";
import { TmdbError, type Tmdb } from "../tmdb.ts";
import type { MediaType } from "../types.ts";
import type { CatalogDb, LocalSearchRow, SyncRow } from "./db.ts";
import type { RecsDb } from "./recs.ts";
import {
  CustomerConflictError,
  UnknownCustomerError,
  type BillingDb,
  type SubscriptionUpdate,
} from "./billing.ts";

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
    setAvailability: vi.fn<CatalogDb["setAvailability"]>(async () => {}),
  } satisfies CatalogDb & { lists: Map<string, number[]> };
  return db;
}

export const daysAgo = (now: Date, days: number) =>
  new Date(now.getTime() - days * 86_400_000).toISOString();

type ExtrasTodoRow = { titleId: number; media: MediaType; tmdbId: number };

/**
 * An in-memory RecsDb that behaves like the SQL: stored extras leave the extras queue and join the
 * fingerprint queue; stored fingerprints and built people leave their queues. `calls` lists every
 * method called, in order, with its arguments.
 */
export function fakeRecsDb(
  opts: {
    /** Titles needing extras, by user id ("" = the nightly queue across everyone). */
    extrasTodo?: Record<string, ExtrasTodoRow[]>;
    /** Titles needing fingerprints, by user id ("" = everyone). */
    fingerprintTodo?: Record<string, { titleId: number; text: string }[]>;
    usersToBuild?: string[];
    claimKick?: boolean;
  } = {},
) {
  const calls: { name: string; args: unknown[] }[] = [];
  const pool = new Set<number>();
  const withExtras = new Set<number>();
  const fingerprinted = new Set<number>();
  const built = new Set<string>();
  const extrasTexts = new Map<number, string>();
  const log = (name: string, args: unknown[]) => calls.push({ name, args });

  const db = {
    calls,
    pool,
    names: () => calls.map((c) => c.name),
    upsertStubs: vi.fn<RecsDb["upsertStubs"]>(async (stubs) => {
      log("upsertStubs", [stubs]);
      return stubs.map((s) => (s.media_type === "tv" ? 500_000 : 0) + s.tmdb_id);
    }),
    poolAdd: vi.fn<RecsDb["poolAdd"]>(async (ids) => {
      log("poolAdd", [ids]);
      let added = 0;
      for (const id of ids) {
        if (pool.has(id)) continue;
        pool.add(id);
        added++;
      }
      return added;
    }),
    extrasTodo: vi.fn<RecsDb["extrasTodo"]>(async (max, userId) => {
      log("extrasTodo", [max, userId]);
      return (opts.extrasTodo?.[userId ?? ""] ?? [])
        .filter((r) => !withExtras.has(r.titleId))
        .slice(0, max);
    }),
    upsertExtras: vi.fn<RecsDb["upsertExtras"]>(async (rows) => {
      log("upsertExtras", [rows]);
      for (const r of rows) {
        withExtras.add(r.title_id);
        extrasTexts.set(r.title_id, r.fingerprint_text);
      }
      return rows.length;
    }),
    fingerprintTodo: vi.fn<RecsDb["fingerprintTodo"]>(async (max, userId) => {
      log("fingerprintTodo", [max, userId]);
      const fromExtras =
        userId === undefined ? [...extrasTexts].map(([titleId, text]) => ({ titleId, text })) : [];
      return [...(opts.fingerprintTodo?.[userId ?? ""] ?? []), ...fromExtras]
        .filter((r) => !fingerprinted.has(r.titleId))
        .slice(0, max);
    }),
    storeFingerprints: vi.fn<RecsDb["storeFingerprints"]>(async (rows, model) => {
      log("storeFingerprints", [rows, model]);
      for (const r of rows) fingerprinted.add(r.titleId);
      return rows.length;
    }),
    usersToBuild: vi.fn<RecsDb["usersToBuild"]>(async (max) => {
      log("usersToBuild", [max]);
      return (opts.usersToBuild ?? []).filter((u) => !built.has(u)).slice(0, max);
    }),
    build: vi.fn<RecsDb["build"]>(async (userId) => {
      log("build", [userId]);
      built.add(userId);
      return 12;
    }),
    claimKick: vi.fn<RecsDb["claimKick"]>(async (userId) => {
      log("claimKick", [userId]);
      return opts.claimKick ?? true;
    }),
  } satisfies RecsDb & Record<string, unknown>;
  return db;
}

/**
 * An in-memory BillingDb. `customers` maps Stripe customer ids to user ids. The supporter flag is
 * worked out like billing_apply_subscription (statuses only; the fake ignores period ends), and
 * an unknown customer throws UnknownCustomerError like the SQL's `unknown_customer`.
 */
export function fakeBillingDb(
  opts: { customers?: Record<string, string>; conflictOnSet?: boolean } = {},
) {
  const byCustomer = new Map<string, string>(Object.entries(opts.customers ?? {}));
  const subs = new Map<string, SubscriptionUpdate & { userId: string }>();
  const userCustomer = (userId: string) =>
    [...byCustomer].find(([, u]) => u === userId)?.[0] ?? null;
  const db = {
    customerFor: vi.fn<BillingDb["customerFor"]>(async (userId) => userCustomer(userId)),
    setCustomer: vi.fn<BillingDb["setCustomer"]>(async (userId, customer) => {
      const owner = byCustomer.get(customer);
      if (opts.conflictOnSet || (owner !== undefined && owner !== userId))
        throw new CustomerConflictError();
      const old = userCustomer(userId);
      if (old) byCustomer.delete(old);
      byCustomer.set(customer, userId);
    }),
    userForCustomer: vi.fn<BillingDb["userForCustomer"]>(
      async (customer) => byCustomer.get(customer) ?? null,
    ),
    applySubscription: vi.fn<BillingDb["applySubscription"]>(async (update): Promise<boolean> => {
      const userId = byCustomer.get(update.customer);
      if (!userId) throw new UnknownCustomerError();
      const old = subs.get(update.subscription);
      const tieWon =
        old?.eventAt === update.eventAt &&
        !["canceled", "incomplete_expired"].includes(old.status) &&
        update.status !== "incomplete";
      if (!old || old.eventAt < update.eventAt || tieWon)
        subs.set(update.subscription, { ...update, userId });
      return db.supporter(userId);
    }),
    supporter(userId: string): boolean {
      return [...subs.values()].some(
        (s) => s.userId === userId && ["active", "trialing", "past_due"].includes(s.status),
      );
    },
  };
  return db;
}

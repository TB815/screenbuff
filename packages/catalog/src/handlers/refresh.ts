// The `catalog-refresh` Edge Function's logic, run nightly by GitHub Actions: reloads the home-page
// lists (trending, now playing, ...) and the US streaming providers from TMDB.
import type { Tmdb } from "../tmdb.ts";
import type { CatalogStub, ProviderRow } from "../types.ts";
import type { CatalogDb, CatalogListKey, HandlerResult } from "./db.ts";

/** In the order the lists are replaced. */
export const REFRESH_LISTS: readonly { key: CatalogListKey; path: string }[] = [
  { key: "trending_week", path: "/trending/all/week" },
  { key: "now_playing", path: "/movie/now_playing" },
  { key: "upcoming", path: "/movie/upcoming" },
  { key: "on_the_air", path: "/tv/on_the_air" },
  { key: "popular_movies", path: "/movie/popular" },
  { key: "popular_tv", path: "/tv/popular" },
];
const PAGES = [1, 2, 3];
const MAX_CONCURRENT_TMDB = 4;

export type RefreshResponse = { lists: number; providers: number; failed: string[] };
export type RefreshError = { error: "unauthorized" | "tmdb_unavailable" };

export type RefreshDeps = {
  tmdb: Tmdb | null;
  db: CatalogDb;
  /** The CATALOG_CRON_SECRET secret. When unset or empty, every call is refused. */
  expectedSecret: string | undefined;
  /** The caller's x-cron-secret header. */
  providedSecret: string | null;
};

/** Compares two strings in time that depends only on their lengths, not on where they differ. */
export function secretsMatch(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Runs `tasks` with at most `limit` running at once; results keep the tasks' order. */
export async function pooled<T>(
  tasks: (() => Promise<T>)[],
  limit: number,
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await tasks[i]!() };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

export async function handleRefresh(
  deps: RefreshDeps,
): Promise<HandlerResult<RefreshResponse | RefreshError>> {
  const { expectedSecret, providedSecret, tmdb, db } = deps;
  if (!expectedSecret || providedSecret === null || !secretsMatch(providedSecret, expectedSecret)) {
    return { status: 401, body: { error: "unauthorized" } };
  }
  if (!tmdb) return { status: 503, body: { error: "tmdb_unavailable" } };

  // Every TMDB request (18 list pages + 2 provider lists) goes through one pool of 4.
  const pageTasks = REFRESH_LISTS.flatMap(({ path }) =>
    PAGES.map((page) => () => tmdb.list(path, page, { region: "US" })),
  );
  const providerTasks = [() => tmdb.providers("movie"), () => tmdb.providers("tv")];
  const settled = await pooled<CatalogStub[] | ProviderRow[]>(
    [...pageTasks, ...providerTasks],
    MAX_CONCURRENT_TMDB,
  );

  const failed: string[] = [];
  let lists = 0;
  for (const [i, { key }] of REFRESH_LISTS.entries()) {
    const pages = settled.slice(i * PAGES.length, (i + 1) * PAGES.length);
    // A list with a missing page is left as it was rather than replaced with a partial one.
    if (pages.some((p) => p.status === "rejected")) {
      console.warn(
        `catalog-refresh: ${key} failed`,
        pages.find((p) => p.status === "rejected"),
      );
      failed.push(key);
      continue;
    }
    const seen = new Set<string>();
    const stubs: CatalogStub[] = [];
    for (const p of pages) {
      for (const stub of (p as PromiseFulfilledResult<CatalogStub[]>).value) {
        const k = `${stub.kind}:${stub.media_type ?? ""}:${stub.tmdb_id}`;
        if (stub.kind !== "title" || seen.has(k)) continue;
        seen.add(k);
        stubs.push(stub);
      }
    }
    const ids = [...new Set(await db.upsertStubs(stubs))];
    await db.replaceList(key, ids);
    lists++;
  }

  const providerResults = settled.slice(pageTasks.length);
  const providers = new Map<number, ProviderRow>();
  for (const r of providerResults) {
    if (r.status === "rejected") {
      console.warn("catalog-refresh: providers failed", r.reason);
      failed.push("providers");
      continue;
    }
    for (const row of r.value as ProviderRow[])
      if (!providers.has(row.id)) providers.set(row.id, row);
  }
  if (providers.size > 0) await db.upsertProviders([...providers.values()]);

  const body = { lists, providers: providers.size, failed: [...new Set(failed)] };
  return { status: failed.length === 0 ? 200 : 502, body };
}

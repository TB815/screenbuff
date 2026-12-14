// The `recs` Edge Function's logic. Two callers:
// - the nightly job (handleRecsNightly), which grows the recommendation pool from TMDB lists, fetches
//   extras (keywords, cast, where to watch) for titles, fingerprints them with OpenAI, and builds
//   picks for active people. One run stops when its time budget is used up and hands back a cursor
//   so the next run carries on (at most 40 runs a night).
// - a signed-in person asking for their picks now (handleRecsKick), at most once every 10 minutes.
// Logs never include user ids.
import { fingerprintText, textMd5 } from "../fingerprint.ts";
import { EMBEDDING_MODEL, type Embedder } from "../openai.ts";
import { TmdbError, type Tmdb } from "../tmdb.ts";
import type { CatalogStub, ExtrasRow, MediaType, TitleExtras } from "../types.ts";
import { pooled } from "./refresh.ts";

/** What the recs handlers need from the database: the recs_* SQL functions (plus catalog stubs). */
export type RecsDb = {
  /** public.recs_pool_add; how many titles were new to the pool. */
  poolAdd(titleIds: number[]): Promise<number>;
  /** public.catalog_upsert_stubs; the ids of the stored rows, in order. */
  upsertStubs(stubs: CatalogStub[]): Promise<number[]>;
  /** public.recs_extras_todo; with userId, only that person's loved titles. */
  extrasTodo(max: number, userId?: string): Promise<{ titleId: number; media: MediaType; tmdbId: number }[]>;
  /** public.recs_extras_upsert; how many rows were stored. */
  upsertExtras(rows: ExtrasRow[]): Promise<number>;
  /** public.recs_fingerprint_todo; with userId, only that person's loved titles. */
  fingerprintTodo(max: number, userId?: string): Promise<{ titleId: number; text: string }[]>;
  /** public.recs_fingerprints_store; how many rows were stored. */
  storeFingerprints(rows: { titleId: number; textMd5: string; embedding: number[] }[], model: string): Promise<number>;
  /** public.recs_users_to_build */
  usersToBuild(max: number): Promise<string[]>;
  /** public.recs_build; how many picks were saved. */
  build(userId: string): Promise<number>;
  /** public.recs_claim_kick; false when this person already asked within 10 minutes. */
  claimKick(userId: string): Promise<boolean>;
};

export type RecsDeps = {
  /** null when TMDB_READ_ACCESS_TOKEN isn't set (CI): no pool or extras then. */
  tmdb: Tmdb | null;
  db: RecsDb;
  /** null when OPENAI_API_KEY isn't set: no new fingerprints then. */
  embedder: Embedder | null;
  now: () => number;
  /** How long one nightly run may keep starting new work, in milliseconds. */
  budgetMs: number;
};

export type RecsCursor = { hop: number; poolPage: number };
export type RecsNightlyResult = {
  next: RecsCursor | null;
  done: { pool: number; extras: number; fingerprints: number; built: number };
};
export type RecsKickResult = { status: 200 | 429; body: { state: "built" | "recent"; built?: number } };

/**
 * The TMDB lists the pool is grown from (roughly 4,000-5,000 titles), walked page by page with a
 * cursor that restarts at 0 each night. Re-adding a title already in the pool costs nothing.
 */
export const RECS_POOL_LISTS: readonly { path: string; pages: number; params?: Record<string, string> }[] = [
  { path: "/movie/top_rated", pages: 100 },
  { path: "/tv/top_rated", pages: 50 },
  { path: "/movie/popular", pages: 20 },
  { path: "/tv/popular", pages: 20 },
  { path: "/movie/now_playing", pages: 3, params: { region: "US" } },
  { path: "/tv/on_the_air", pages: 3 },
];

/** Every list page in cursor order. */
export function recsPoolPages(): { path: string; page: number; params: Record<string, string> }[] {
  return RECS_POOL_LISTS.flatMap(({ path, pages, params }) =>
    Array.from({ length: pages }, (_, i) => ({ path, page: i + 1, params: params ?? {} })),
  );
}

const MAX_HOPS = 40;
const MAX_CONCURRENT_TMDB = 4;
const EXTRAS_BATCH = 40;
const FINGERPRINT_BATCH = 100;
const BUILD_BATCH = 50;
const KICK_EXTRAS = 30;
/**
 * How long a kick keeps starting TMDB and OpenAI requests, in milliseconds. Supabase stops a function
 * after 150 s, so a hanging TMDB must not keep the build from running.
 */
export const KICK_BUDGET_MS = 60_000;

export function extrasRow(titleId: number, e: TitleExtras): ExtrasRow {
  return {
    title_id: titleId,
    keywords: e.keywords,
    origin_countries: e.originCountries,
    fingerprint_text: fingerprintText(e),
    availability: e.availability.map((a) => ({
      provider_id: a.providerId,
      provider_name: a.providerName,
      kind: a.kind,
      display_priority: a.displayPriority,
    })),
  };
}

/**
 * Fetches extras, 4 at a time. A request is not started once `hasTime` says the budget is gone.
 * `refused` holds titles TMDB will keep refusing (adult, or a 4xx such as 404 that is about the title);
 * `unavailable` holds titles that failed in a way that says TMDB itself is in trouble (5xx, 429 after
 * the retry, 401/403, a timeout or a network error). Titles never started are in no list.
 */
async function fetchExtras(
  tmdb: Tmdb,
  todo: { titleId: number; media: MediaType; tmdbId: number }[],
  hasTime: () => boolean,
): Promise<{ rows: ExtrasRow[]; refused: number[]; unavailable: number[] }> {
  const settled = await pooled<TitleExtras | null | "late">(
    todo.map((t) => async () => (hasTime() ? await tmdb.extras(t.media, t.tmdbId) : "late")),
    MAX_CONCURRENT_TMDB,
  );
  const rows: ExtrasRow[] = [];
  const refused: number[] = [];
  const unavailable: number[] = [];
  for (const [i, r] of settled.entries()) {
    const { titleId } = todo[i]!;
    if (r.status === "rejected") {
      console.warn("recs: TMDB extras failed", r.reason);
      (refusedByTmdb(r.reason) ? refused : unavailable).push(titleId);
    } else if (r.value === null) {
      refused.push(titleId);
    } else if (r.value !== "late") {
      rows.push(extrasRow(titleId, r.value));
    }
  }
  return { rows, refused, unavailable };
}

/** A 4xx about the title itself (like 404), as opposed to TMDB being down or refusing us. */
function refusedByTmdb(err: unknown): boolean {
  if (!(err instanceof TmdbError)) return false;
  const s = err.status;
  return s >= 400 && s <= 499 && s !== 401 && s !== 403 && s !== 429;
}

/** Embeds and stores one batch of fingerprints; how many were stored. Throws when OpenAI fails. */
async function fingerprintBatch(
  embedder: Embedder,
  db: RecsDb,
  todo: { titleId: number; text: string }[],
): Promise<number> {
  const vectors = await embedder.embed(todo.map((t) => t.text));
  const rows = todo.map((t, i) => ({ titleId: t.titleId, textMd5: textMd5(t.text), embedding: vectors[i]! }));
  return db.storeFingerprints(rows, EMBEDDING_MODEL);
}

/**
 * One nightly run: (1) the pool lists from the cursor, (2) extras in batches of 40, (3) fingerprints
 * in batches of 100, (4) builds for people who need them, until the budget runs out. `next` is set
 * when work is left, this run got something done, and fewer than 40 runs have happened tonight.
 */
export async function handleRecsNightly(deps: RecsDeps, state: RecsCursor): Promise<RecsNightlyResult> {
  const { tmdb, db, embedder, now } = deps;
  const deadline = now() + deps.budgetMs;
  const hasTime = () => now() < deadline;
  const done = { pool: 0, extras: 0, fingerprints: 0, built: 0 };
  let poolPage = state.poolPage;
  let progressed = false;
  let finished = false;

  run: {
    if (tmdb) {
      // (1) Pool: 4 list pages at a time. A failed page is skipped; tomorrow's walk tries it again.
      const pages = recsPoolPages();
      while (poolPage < pages.length) {
        if (!hasTime()) break run;
        const group = pages.slice(poolPage, poolPage + MAX_CONCURRENT_TMDB);
        const settled = await pooled(
          group.map((p) => () => tmdb.list(p.path, p.page, p.params)),
          MAX_CONCURRENT_TMDB,
        );
        const seen = new Set<string>();
        const stubs: CatalogStub[] = [];
        for (const r of settled) {
          if (r.status === "rejected") {
            console.warn("recs: a pool list page failed", r.reason);
            continue;
          }
          // Only a page that answered counts as progress: a night with TMDB down must not use
          // up every run walking past failed pages.
          progressed = true;
          for (const stub of r.value) {
            const key = `${stub.media_type}:${stub.tmdb_id}`;
            if (stub.kind !== "title" || seen.has(key)) continue;
            seen.add(key);
            stubs.push(stub);
          }
        }
        if (stubs.length > 0) {
          const ids = await db.upsertStubs(stubs);
          done.pool += await db.poolAdd([...new Set(ids)]);
        }
        poolPage += group.length;
      }

      // (2) Extras. Titles TMDB refused or failed on stay queued, so they are skipped for this run. Only
      // a batch with no extras and failures that point at TMDB itself stops the stage: titles TMDB
      // keeps refusing (adult, 404) must never block the titles queued behind them.
      const skipped = new Set<number>();
      for (;;) {
        if (!hasTime()) break run;
        const todo = (await db.extrasTodo(EXTRAS_BATCH + skipped.size))
          .filter((t) => !skipped.has(t.titleId))
          .slice(0, EXTRAS_BATCH);
        if (todo.length === 0) break;
        const { rows, refused, unavailable } = await fetchExtras(tmdb, todo, hasTime);
        for (const id of [...refused, ...unavailable]) skipped.add(id);
        if (rows.length > 0) {
          done.extras += await db.upsertExtras(rows);
          progressed = true;
        } else if (unavailable.length > 0) {
          console.warn("recs: TMDB is failing; leaving the rest of the extras for tomorrow");
          break;
        }
      }
    }

    // (3) Fingerprints.
    if (embedder) {
      const stored = new Set<number>();
      for (;;) {
        if (!hasTime()) break run;
        const todo = await db.fingerprintTodo(FINGERPRINT_BATCH);
        if (todo.length === 0) break;
        // A title queued again right after it was stored would loop forever; stop instead.
        if (todo.some((t) => stored.has(t.titleId))) {
          console.warn("recs: stored fingerprints are still queued; stopping fingerprints");
          break;
        }
        try {
          done.fingerprints += await fingerprintBatch(embedder, db, todo);
        } catch (err) {
          console.warn("recs: OpenAI embeddings failed; leaving the rest for tomorrow", err);
          break;
        }
        for (const t of todo) stored.add(t.titleId);
        progressed = true;
      }
    }

    // (4) Builds. A failed build is logged and that person is skipped for this run.
    const tried = new Set<string>();
    for (;;) {
      if (!hasTime()) break run;
      const users = (await db.usersToBuild(BUILD_BATCH)).filter((u) => !tried.has(u));
      if (users.length === 0) break;
      for (const userId of users) {
        if (!hasTime()) break run;
        tried.add(userId);
        try {
          await db.build(userId);
          done.built++;
          progressed = true;
        } catch (err) {
          console.warn("recs: a build failed", err);
        }
      }
    }
    finished = true;
  }

  const handOn = !finished && progressed && state.hop + 1 < MAX_HOPS;
  return { next: handOn ? { hop: state.hop + 1, poolPage } : null, done };
}

/**
 * Builds one person's picks now: extras and fingerprints for their own loved titles first, then the
 * build. A failing TMDB or OpenAI call is logged and skipped; the build always runs. No new TMDB
 * request starts after KICK_BUDGET_MS, and fingerprints are skipped once it has passed.
 */
export async function handleRecsKick(deps: RecsDeps, userId: string): Promise<RecsKickResult> {
  const { tmdb, db, embedder, now } = deps;
  if (!(await db.claimKick(userId))) return { status: 429, body: { state: "recent" } };
  const deadline = now() + KICK_BUDGET_MS;
  const hasTime = () => now() < deadline;

  if (tmdb) {
    try {
      const todo = await db.extrasTodo(KICK_EXTRAS, userId);
      if (todo.length > 0) {
        const { rows } = await fetchExtras(tmdb, todo, hasTime);
        if (rows.length > 0) await db.upsertExtras(rows);
      }
    } catch (err) {
      console.warn("recs: kick extras failed", err);
    }
  }

  if (embedder && hasTime()) {
    try {
      const todo = await db.fingerprintTodo(FINGERPRINT_BATCH, userId);
      if (todo.length > 0) await fingerprintBatch(embedder, db, todo);
    } catch (err) {
      console.warn("recs: kick fingerprints failed", err);
    }
  }

  const built = await db.build(userId);
  return { status: 200, body: { state: "built", built } };
}

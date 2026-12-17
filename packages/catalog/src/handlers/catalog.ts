// The `catalog` Edge Function's logic: search, and fetching a title or person from TMDB on demand.
// Pure: everything it talks to comes in through `deps`, so tests run it without Deno or a network.
import { TmdbError, type Tmdb } from "../tmdb.ts";
import type { CatalogStub, MediaType } from "../types.ts";
import type { CatalogDb, HandlerResult, LocalSearchRow, SyncRow } from "./db.ts";

export type SearchResult = {
  kind: "title" | "person";
  media_type?: MediaType;
  tmdb_id: number;
  name: string;
  year: number | null;
  image_path: string | null;
};

export type CatalogRequest =
  | { action: "search"; q: string }
  | { action: "ensure_title"; media_type: MediaType; tmdb_id: number }
  | { action: "ensure_person"; tmdb_id: number };

export type EnsureTitleResponse =
  { status: "ok"; title_id: number } | { status: "not_found" } | { status: "unavailable" };
export type EnsurePersonResponse =
  { status: "ok"; person_id: number } | { status: "not_found" } | { status: "unavailable" };
export type CatalogResponse =
  { results: SearchResult[] } | EnsureTitleResponse | EnsurePersonResponse;
export type BadRequest = { error: "bad_request" };

export type CatalogDeps = {
  /** null when TMDB_READ_ACCESS_TOKEN isn't set (CI, e2e): everything then works from local data only. */
  tmdb: Tmdb | null;
  db: CatalogDb;
  now: () => Date;
};

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 100;
/** Ask TMDB too when fewer than this many local results are good matches. */
const ENOUGH_STRONG_RESULTS = 8;
const STRONG_SCORE = 0.4;
const FRESH_FOR_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_INT = 2 ** 31 - 1;

const BAD_REQUEST: HandlerResult<BadRequest> = { status: 400, body: { error: "bad_request" } };

function isId(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_INT;
}

export function parseCatalogRequest(raw: unknown): CatalogRequest | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  switch (r.action) {
    case "search":
      return typeof r.q === "string" ? { action: "search", q: r.q } : null;
    case "ensure_title":
      return (r.media_type === "movie" || r.media_type === "tv") && isId(r.tmdb_id)
        ? { action: "ensure_title", media_type: r.media_type, tmdb_id: r.tmdb_id }
        : null;
    case "ensure_person":
      return isId(r.tmdb_id) ? { action: "ensure_person", tmdb_id: r.tmdb_id } : null;
    default:
      return null;
  }
}

export async function handleCatalog(
  raw: unknown,
  deps: CatalogDeps,
): Promise<HandlerResult<CatalogResponse | BadRequest>> {
  const req = parseCatalogRequest(raw);
  if (!req) return BAD_REQUEST;
  switch (req.action) {
    case "search":
      return { status: 200, body: { results: await search(req.q, deps) } };
    case "ensure_title":
      return { status: 200, body: await ensureTitle(deps, req.media_type, req.tmdb_id) };
    case "ensure_person":
      return { status: 200, body: await ensurePerson(req.tmdb_id, deps) };
  }
}

// ---------------------------------------------------------------- search

const resultKey = (r: { kind: string; media_type?: string | null; tmdb_id: number }) =>
  `${r.kind}:${r.media_type ?? ""}:${r.tmdb_id}`;

function fromLocal(row: LocalSearchRow): SearchResult {
  const out: SearchResult = {
    kind: row.kind,
    tmdb_id: row.tmdb_id,
    name: row.name,
    year: row.year,
    image_path: row.image_path,
  };
  if (row.kind === "title" && row.media_type) out.media_type = row.media_type;
  return out;
}

function fromStub(stub: CatalogStub): SearchResult {
  const year = stub.release_date ? Number(stub.release_date.slice(0, 4)) : NaN;
  const out: SearchResult = {
    kind: stub.kind,
    tmdb_id: stub.tmdb_id,
    name: stub.name,
    year: Number.isFinite(year) ? year : null,
    image_path: stub.poster_path,
  };
  if (stub.kind === "title" && stub.media_type) out.media_type = stub.media_type;
  return out;
}

async function search(q: string, { tmdb, db }: CatalogDeps): Promise<SearchResult[]> {
  const query = q.trim();
  if (query === "" || query.length > MAX_QUERY_LENGTH) return [];

  const local = [...(await db.searchCatalog(query, MAX_RESULTS))].sort((a, b) => b.score - a.score);
  const results = local.map(fromLocal);
  const strong = local.filter((r) => r.score >= STRONG_SCORE).length;
  if (strong >= ENOUGH_STRONG_RESULTS || !tmdb) return results.slice(0, MAX_RESULTS);

  let stubs: CatalogStub[];
  try {
    stubs = await tmdb.searchMulti(query);
  } catch (err) {
    console.warn("catalog search: TMDB search failed", err);
    return results.slice(0, MAX_RESULTS);
  }
  if (stubs.length > 0) {
    try {
      await db.upsertStubs(stubs);
    } catch (err) {
      // The results can still be shown; ensure_title stores the row when someone opens it.
      console.warn("catalog search: saving TMDB stubs failed", err);
    }
  }

  const seen = new Set(results.map(resultKey));
  for (const stub of stubs) {
    if (results.length >= MAX_RESULTS) break;
    const key = resultKey(stub);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(fromStub(stub));
  }
  return results.slice(0, MAX_RESULTS);
}

// ---------------------------------------------------------------- ensure

function isFresh(row: SyncRow | null, now: Date): boolean {
  if (!row?.details_synced_at) return false;
  const synced = Date.parse(row.details_synced_at);
  return Number.isFinite(synced) && now.getTime() - synced < FRESH_FOR_MS;
}

/**
 * Shared flow for titles and people: serve a fresh row, otherwise fetch from TMDB and store it.
 * If TMDB fails, fall back to whatever row we have (even a stale one or a bare stub).
 */
async function ensure<T>(
  row: SyncRow | null,
  deps: CatalogDeps,
  fetch: (tmdb: Tmdb) => Promise<T>,
  store: (data: T) => Promise<number | null>,
): Promise<{ status: "ok"; id: number } | { status: "not_found" } | { status: "unavailable" }> {
  if (row && isFresh(row, deps.now())) return { status: "ok", id: row.id };
  if (!deps.tmdb) return row ? { status: "ok", id: row.id } : { status: "unavailable" };

  let data: T;
  try {
    data = await fetch(deps.tmdb);
  } catch (err) {
    if (row) return { status: "ok", id: row.id };
    if (err instanceof TmdbError && err.status === 404) return { status: "not_found" };
    console.warn("catalog ensure: TMDB failed", err);
    return { status: "unavailable" };
  }
  const id = await store(data);
  return id === null ? { status: "not_found" } : { status: "ok", id };
}

/** Makes sure the title is stored (fetching it from TMDB when missing or stale) and returns its id. */
export async function ensureTitle(
  deps: CatalogDeps,
  mediaType: MediaType,
  tmdbId: number,
): Promise<EnsureTitleResponse> {
  const row = await deps.db.findTitle(mediaType, tmdbId);
  const r = await ensure(
    row,
    deps,
    (tmdb) => (mediaType === "movie" ? tmdb.movie(tmdbId) : tmdb.show(tmdbId)),
    async (bundle) => {
      const id = await deps.db.upsertTitle(bundle);
      // null availability: the response had no where-to-watch part, so keep what is stored.
      if (id !== null && bundle.availability !== null) {
        // Where to watch is a bonus: failing to store it never fails the page.
        try {
          await deps.db.setAvailability(id, bundle.availability);
        } catch (err) {
          console.warn("catalog ensure: storing where-to-watch failed", err);
        }
      }
      return id;
    },
  );
  return r.status === "ok" ? { status: "ok", title_id: r.id } : r;
}

async function ensurePerson(tmdbId: number, deps: CatalogDeps): Promise<EnsurePersonResponse> {
  const row = await deps.db.findPerson(tmdbId);
  const r = await ensure(
    row,
    deps,
    (tmdb) => tmdb.person(tmdbId),
    (payload) => deps.db.upsertPerson(payload),
  );
  return r.status === "ok" ? { status: "ok", person_id: r.id } : r;
}

// What goes in the sitemap. Every query runs signed out (see createAnonClient), so row-level
// security keeps private accounts' people, lists and reviews out; nothing here decides privacy.
import { personPath, titlePath } from "@screenbuff/catalog";
import { listPath, type ScreenbuffClient } from "@screenbuff/db";
import type { MetadataRoute } from "next";

/** Google's limit is 50,000 addresses per file; this stays under it. */
export const SITEMAP_PAGE = 45_000;
const READ_PAGE = 1000; // the database returns at most this many rows per request
const SLOT = 1000; // room for this many files per kind

const KINDS = ["titles", "best-episodes", "people", "profiles", "lists", "reviews"] as const;
export type SitemapKind = (typeof KINDS)[number];

export function sitemapId(kind: SitemapKind, page: number): number {
  return KINDS.indexOf(kind) * SLOT + page;
}

export function parseSitemapId(id: number): { kind: SitemapKind; page: number } | null {
  if (!Number.isInteger(id) || id < 0) return null;
  const kind = KINDS[Math.floor(id / SLOT)];
  return kind ? { kind, page: id % SLOT } : null;
}

export function chunkCount(total: number): number {
  return Math.ceil(total / SITEMAP_PAGE);
}

type Entry = MetadataRoute.Sitemap[number];
type Row = Record<string, unknown>;

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** Reads rows [from, to) in the database's page size. */
async function readRange(
  from: number,
  to: number,
  read: (start: number, end: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let start = from; start < to; start += READ_PAGE) {
    const end = Math.min(start + READ_PAGE, to) - 1;
    const batch = must(await read(start, end)) as Row[];
    rows.push(...batch);
    if (batch.length < end - start + 1) break;
  }
  return rows;
}

async function count(query: PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count: n, error } = await query;
  if (error) throw new Error(error.message);
  return n ?? 0;
}

// Deploy-gap fallbacks (remove later): the website goes live about 10 minutes before the database
// update that adds the sitemap functions. Until then a missing function (PostgREST PGRST202,
// Postgres 42883) counts as "nothing to list" instead of failing the sitemap.
function isMissingFunction(error: { code?: string }): boolean {
  return error.code === "PGRST202" || error.code === "42883";
}

/** Public, good-standing shows with at least 3 different people's Top 5s (decided in the database). */
async function qualifyingShows(client: ScreenbuffClient): Promise<Row[]> {
  const { data, error } = await client.rpc("sitemap_best_episode_shows");
  if (error) {
    if (isMissingFunction(error)) return [];
    throw new Error(error.message);
  }
  return data as Row[];
}

async function profileCount(client: ScreenbuffClient): Promise<number> {
  const { data, error } = await client.rpc("sitemap_profiles_count");
  if (error) {
    if (isMissingFunction(error)) return 0;
    throw new Error(error.message);
  }
  return data;
}

/** The ids of the sitemap files, always at least one per kind (an empty one is a valid file). */
export async function sitemapIds(client: ScreenbuffClient): Promise<{ id: number }[]> {
  const [titles, bestShows, people, profiles, lists, reviews] = await Promise.all([
    count(
      client
        .from("titles")
        .select("id", { count: "exact", head: true })
        .not("details_synced_at", "is", null),
    ),
    qualifyingShows(client).then((shows) => shows.length),
    count(
      client.from("people").select("id, credits!inner(person_id)", { count: "exact", head: true }),
    ),
    profileCount(client),
    count(client.from("lists").select("id", { count: "exact", head: true })),
    count(
      client
        .from("logs")
        .select("id", { count: "exact", head: true })
        .not("review", "is", null)
        .neq("review", ""),
    ),
  ]);
  const totals: Record<SitemapKind, number> = {
    titles,
    "best-episodes": bestShows,
    people,
    profiles,
    lists,
    reviews,
  };
  return KINDS.flatMap((kind) =>
    Array.from({ length: Math.max(1, chunkCount(totals[kind])) }, (_, page) => ({
      id: sitemapId(kind, page),
    })),
  );
}

function entry(site: string, path: string, updatedAt?: unknown): Entry {
  return {
    url: `${site}${path}`,
    ...(typeof updatedAt === "string" ? { lastModified: updatedAt } : {}),
  };
}

/** The addresses in one sitemap file. `site` is SITE_URL with no trailing slash. */
export async function sitemapEntries(
  client: ScreenbuffClient,
  id: number,
  site: string,
): Promise<Entry[] | null> {
  const parsed = parseSitemapId(id);
  if (!parsed) return null;
  const from = parsed.page * SITEMAP_PAGE;
  const to = from + SITEMAP_PAGE;

  switch (parsed.kind) {
    case "titles": {
      const rows = await readRange(from, to, (start, end) =>
        client
          .from("titles")
          .select("media_type, tmdb_id, name, updated_at")
          .not("details_synced_at", "is", null)
          .order("id")
          .range(start, end),
      );
      return rows.map((r) =>
        entry(site, titlePath(r as { media_type: "movie" | "tv"; tmdb_id: number; name: string }), r.updated_at),
      );
    }
    case "best-episodes": {
      const shows = (await qualifyingShows(client)).slice(from, to);
      return shows.map((r) =>
        entry(
          site,
          `${titlePath({ media_type: "tv", tmdb_id: r.tmdb_id as number, name: r.name as string })}/best-episodes`,
        ),
      );
    }
    case "people": {
      const rows = await readRange(from, to, (start, end) =>
        client
          .from("people")
          .select("tmdb_id, name, updated_at, credits!inner(person_id)")
          .limit(1, { referencedTable: "credits" })
          .order("id")
          .range(start, end),
      );
      return rows.map((r) =>
        entry(site, personPath(r as { tmdb_id: number; name: string }), r.updated_at),
      );
    }
    case "profiles": {
      // Through a database function, so suspended, banned and limited accounts stay out.
      const rows: Row[] = [];
      for (let start = from; start < to; start += READ_PAGE) {
        const { data, error } = await client.rpc("sitemap_profiles", {
          p_offset: start,
          p_limit: Math.min(READ_PAGE, to - start),
        });
        if (error) {
          if (isMissingFunction(error)) break;
          throw new Error(error.message);
        }
        rows.push(...(data as Row[]));
        if (data.length < Math.min(READ_PAGE, to - start)) break;
      }
      return rows.map((r) => entry(site, `/u/${r.username as string}`, r.updated_at));
    }
    case "lists": {
      const rows = await readRange(from, to, (start, end) =>
        client.from("lists").select("id, name, updated_at").order("id").range(start, end),
      );
      return rows.map((r) => entry(site, listPath(r.id as number, r.name as string), r.updated_at));
    }
    case "reviews": {
      const rows = await readRange(from, to, (start, end) =>
        client
          .from("logs")
          .select("id, updated_at")
          .not("review", "is", null)
          .neq("review", "")
          .order("id")
          .range(start, end),
      );
      return rows.map((r) => entry(site, `/review/${r.id as number}`, r.updated_at));
    }
  }
}

/** Like sitemapEntries, but a bad database moment gives an empty file (and a log line), not a 500. */
export async function safeSitemapEntries(
  client: ScreenbuffClient,
  id: number,
  site: string,
): Promise<Entry[]> {
  try {
    return (await sitemapEntries(client, id, site)) ?? [];
  } catch (error) {
    console.error("sitemap: could not read file", id, error);
    return [];
  }
}

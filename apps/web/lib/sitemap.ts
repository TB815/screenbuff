// What goes in the sitemap. Every query runs signed out (see createAnonClient), so row-level
// security keeps private accounts' people, lists and reviews out; nothing here decides privacy.
import { personPath, titlePath } from "@screenbuff/catalog";
import { listPath, type ScreenbuffClient } from "@screenbuff/db";
import type { MetadataRoute } from "next";
import { BEST_EPISODES_MIN_LISTS } from "./seo";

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

/**
 * Shows that at least BEST_EPISODES_MIN_LISTS different people have a Top 5 for (as far as a
 * stranger can see: private accounts' Top 5s don't count here).
 */
async function qualifyingShows(client: ScreenbuffClient): Promise<number[]> {
  const picks = await readRange(0, Number.MAX_SAFE_INTEGER, (start, end) =>
    client
      .from("top5_picks")
      .select("log_id, logs!inner(title_id, user_id)")
      .eq("rank", 1)
      .order("log_id")
      .range(start, end),
  );
  const people = new Map<number, Set<string>>();
  for (const pick of picks) {
    const log = pick.logs as { title_id: number; user_id: string };
    const set = people.get(log.title_id) ?? new Set<string>();
    set.add(log.user_id);
    people.set(log.title_id, set);
  }
  return [...people]
    .filter(([, set]) => set.size >= BEST_EPISODES_MIN_LISTS)
    .map(([titleId]) => titleId)
    .sort((a, b) => a - b);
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
    qualifyingShows(client).then((ids) => ids.length),
    count(
      client.from("people").select("id, credits!inner(person_id)", { count: "exact", head: true }),
    ),
    count(
      client
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .not("username", "is", null)
        .eq("is_private", false),
    ),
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
      const ids = (await qualifyingShows(client)).slice(from, to);
      const shows: Row[] = [];
      for (let i = 0; i < ids.length; i += READ_PAGE) {
        shows.push(
          ...(must(
            await client
              .from("titles")
              .select("tmdb_id, name, updated_at")
              .eq("media_type", "tv")
              .in("id", ids.slice(i, i + READ_PAGE))
              .order("id"),
          ) as Row[]),
        );
      }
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
      const rows = await readRange(from, to, (start, end) =>
        client
          .from("profiles")
          .select("username, updated_at")
          .not("username", "is", null)
          .eq("is_private", false)
          .order("id")
          .range(start, end),
      );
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

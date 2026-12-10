// Finds which title an import item means. In order: the TMDB id, the IMDb id, the shared match
// cache, a title already in our catalog with the same name and a year within one, and finally a
// TMDB search by name. Anything else is left for the person to match by hand.
import { ensureTitle, type CatalogStub } from "@screenbuff/catalog";
import type { TitleRef } from "../types.ts";
import type { MatchDeps } from "./deps.ts";

/** Lowercase, accents and punctuation removed, spaces collapsed. Names with no Latin letters or
 *  digits (Japanese, Russian, ...) are only lowercased, so they never all become "". */
export function normalizeName(name: string): string {
  const lower = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const plain = lower.replace(/[^a-z0-9]+/g, " ").trim();
  return plain !== "" ? plain : name.trim().toLowerCase();
}

/** Key in the shared match cache (public.import_title_matches). */
export function matchKey(ref: TitleRef): string {
  const prefix = ref.media === "movie" ? "letterboxd" : "tv";
  return `${prefix}:${normalizeName(ref.name)}|${ref.year ?? ""}`;
}

const yearOf = (stub: CatalogStub): number | null => {
  const y = stub.release_date ? Number(stub.release_date.slice(0, 4)) : NaN;
  return Number.isInteger(y) ? y : null;
};

/** Our title id for a TMDB title, storing it first if needed. Throws when TMDB is down. */
async function ensure(
  deps: MatchDeps,
  media: "movie" | "tv",
  tmdbId: number,
): Promise<number | null> {
  const r = await ensureTitle(deps.catalog, media, tmdbId);
  if (r.status === "ok") return r.title_id;
  // Without TMDB, "unavailable" just means the title isn't stored here: try the other ways.
  if (r.status === "unavailable" && deps.tmdb) throw new Error("tmdb_unavailable");
  return null;
}

export async function matchTitle(deps: MatchDeps, ref: TitleRef): Promise<number | null> {
  const { tmdb, db } = deps;

  if (ref.tmdbId) {
    const id = await ensure(deps, ref.media, ref.tmdbId);
    if (id !== null) return id;
  }

  if (ref.imdbId && tmdb) {
    const found = await tmdb.findByImdb(ref.imdbId);
    if (found) {
      const id = await ensure(deps, found.media, found.tmdbId);
      if (id !== null) return id;
    }
  }

  const key = matchKey(ref);
  const cached = await db.cachedMatch(key);
  if (cached !== null) return cached;

  const local = await db.localTitle(ref.media, ref.name, ref.year);
  if (local) return local.id;

  // A name alone is too loose: only search TMDB when there is a year to check against.
  if (!tmdb || ref.year === null) return null;
  const year = ref.year;
  const search = (y: number | null) =>
    ref.media === "movie" ? tmdb.searchMovie(ref.name, y) : tmdb.searchShow(ref.name, y);
  const wanted = normalizeName(ref.name);
  const pick = (stubs: CatalogStub[]) =>
    stubs.find((s) => {
      const y = yearOf(s);
      return normalizeName(s.name) === wanted && y !== null && Math.abs(y - year) <= 1;
    });

  // TMDB's year filter is exact, so a film dated a year apart is only found without it.
  const hit = pick(await search(year)) ?? pick(await search(null));
  if (!hit) return null;
  const id = await ensure(deps, ref.media, hit.tmdb_id);
  if (id !== null) await db.saveMatch(key, id);
  return id;
}

const EXTRA_FOLDS: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  đ: "d",
  ł: "l",
  ð: "d",
  þ: "th",
};

/** Lowercase, strip accents, join words with "-", max 80 characters; "untitled" if nothing is left. */
export function slugify(name: string): string {
  const folded = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[ßæœøđłðþ]/g, (c) => EXTRA_FOLDS[c] ?? c);
  const slug = folded
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug === "" ? "untitled" : slug;
}

export function titlePath(t: { media_type: "movie" | "tv"; tmdb_id: number; name: string }): string {
  return `/${t.media_type}/${t.tmdb_id}-${slugify(t.name)}`;
}

export function personPath(p: { tmdb_id: number; name: string }): string {
  return `/person/${p.tmdb_id}-${slugify(p.name)}`;
}

/** Parses the "{tmdbId}-{slug}" URL segment. The slug is cosmetic; only the id matters. */
export function parseTitleParam(param: string): { tmdbId: number; slug: string } | null {
  const m = /^(\d+)(?:-(.*))?$/.exec(param);
  if (!m) return null;
  const tmdbId = Number(m[1]);
  if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return null;
  return { tmdbId, slug: m[2] ?? "" };
}

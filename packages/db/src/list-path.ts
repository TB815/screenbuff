import { slugify } from "@screenbuff/catalog";

/** A list's address: "/list/{id}-{slug}". Only the id matters; the slug is for people. */
export function listPath(id: number, name: string): string {
  return `/list/${id}-${slugify(name)}`;
}

/** The list id from the "{id}" or "{id}-{slug}" URL segment, or null if there isn't one. */
export function parseListParam(param: string): number | null {
  const m = /^(\d+)(?:-.*)?$/.exec(param);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

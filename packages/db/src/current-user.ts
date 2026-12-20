import type { ScreenbuffClient } from "./client";

/** The signed-in person's id. Throws "not_authenticated" when nobody is signed in. */
export async function currentUserId(client: ScreenbuffClient): Promise<string> {
  const id = await currentUserIdOrNull(client);
  if (!id) throw new Error("not_authenticated");
  return id;
}

/** The signed-in person's id, or null for a signed-out visitor. */
export async function currentUserIdOrNull(client: ScreenbuffClient): Promise<string | null> {
  const { data, error } = await client.auth.getUser();
  if (error) {
    if (error.name === "AuthSessionMissingError") return null;
    throw error;
  }
  return data.user?.id ?? null;
}

/** Shape of a person in lists of people (followers, authors, actors). */
export type UserRow = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  /** Shows the Supporter badge. Only set where the badge is shown (comments, reviews, the feed). */
  supporter?: boolean;
};

export const USER_ROW_COLUMNS = "id, username, display_name, avatar_url";
/** A person whose supporter badge shows beside their name (the author of a comment or review). */
export const AUTHOR_COLUMNS = `${USER_ROW_COLUMNS}, supporter`;

/**
 * True when a select names a column the database doesn't have yet. The website goes live a few
 * minutes before the database update, so a query with a new column needs a way to do without it.
 * Postgres says 42703 (undefined column), PostgREST PGRST204 (not in the schema cache).
 */
export function isMissingColumn(error: { code?: string }): boolean {
  return error.code === "42703" || error.code === "PGRST204";
}

/**
 * True when the database doesn't have a function yet, for the same few minutes. Postgres says 42883
 * (undefined function), PostgREST PGRST202 (not in the schema cache).
 */
export function isMissingFunction(error: { code?: string }): boolean {
  return error.code === "PGRST202" || error.code === "42883";
}

/** True when a Supabase error is the database's "not allowed" (42501). */
export function isForbidden(error: { code?: string; message: string }): boolean {
  return error.code === "42501" || error.message.includes("insufficient_privilege");
}

/** True for a timestamp the database hands back (ISO 8601), so it is safe in a paging filter. */
export function isIsoTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)?$/.test(value);
}

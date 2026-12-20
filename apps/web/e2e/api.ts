// Sets up test data straight through the database API as the person signed in to a browser
// window (much quicker than clicking through every screen). Accounts themselves are still made
// through the sign-up screens, so they are cleaned up after each test.
import { readFileSync } from "node:fs";
import { expect, type Browser, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** The Supabase address and public key, from the environment (CI) or apps/web/.env.local. */
function supabaseSettings(): { url: string; anonKey: string } {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    const file = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    const value = (key: string) =>
      new RegExp(`^${key}=(.*)$`, "m").exec(file)?.[1]?.trim().replace(/^"|"$/g, "");
    url ??= value("NEXT_PUBLIC_SUPABASE_URL");
    anonKey ??= value("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  if (!url || !anonKey) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and _ANON_KEY.");
  return { url, anonKey };
}

/** The signed-in person's access token, read from the browser's Supabase session cookie. */
async function accessToken(context: BrowserContext): Promise<string> {
  const chunks = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split(".")[1] ?? -1) - Number(b.name.split(".")[1] ?? -1));
  let raw = chunks.map((c) => c.value).join("");
  if (raw.startsWith("base64-")) raw = Buffer.from(raw.slice(7), "base64url").toString("utf8");
  const token = (JSON.parse(raw) as { access_token?: string }).access_token;
  if (!token) throw new Error("No Supabase session in the cookies.");
  return token;
}

/** A database client acting as the person signed in to this browser window. */
export async function apiAs(context: BrowserContext): Promise<SupabaseClient> {
  const { url, anonKey } = supabaseSettings();
  const token = await accessToken(context);
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function titleId(db: SupabaseClient, mediaType: "movie" | "tv", tmdbId: number) {
  const row = must(
    await db.from("titles").select("id").eq("media_type", mediaType).eq("tmdb_id", tmdbId).single(),
  ) as { id: number };
  return row.id;
}

export const AMELIE_TMDB = 900000003;
export const HARBOR_TMDB = 900000002;

/** Logs a title as the signed-in person and returns the log's id. */
export async function logTitle(
  db: SupabaseClient,
  input: {
    titleId: number;
    kind: "movie" | "show";
    review: string | null;
    spoilers?: boolean;
    /** YYYY-MM-DD; today when left out. */
    watchedOn?: string;
  },
): Promise<number> {
  const { data: auth } = await db.auth.getUser();
  const row = must(
    await db
      .from("logs")
      .insert({
        user_id: auth.user?.id,
        title_id: input.titleId,
        kind: input.kind,
        rating: 4.5,
        review: input.review,
        contains_spoilers: input.spoilers ?? false,
        ...(input.watchedOn ? { watched_on: input.watchedOn } : {}),
      })
      .select("id")
      .single(),
  ) as { id: number };
  return row.id;
}

export async function setPrivate(db: SupabaseClient, isPrivate: boolean) {
  const { data: auth } = await db.auth.getUser();
  must(
    await db
      .from("profiles")
      .update({ is_private: isPrivate })
      .eq("id", auth.user?.id ?? ""),
  );
}

export async function createList(db: SupabaseClient, name: string, titleIds: number[]) {
  const listId = must(
    await db.rpc("create_list", { p_name: name, p_ranked: false, p_collaborative: false }),
  ) as number;
  for (const id of titleIds)
    must(await db.rpc("add_to_list", { p_list_id: listId, p_title_id: id }));
  return listId;
}

/** Saves the person's Top 5 for Harbor Lights: `episodeIndexes` pick from its first six episodes (0 = first), in rank order. */
export async function saveTop5(db: SupabaseClient, harbor: number, episodeIndexes: number[]) {
  const episodes = must(
    await db.from("episodes").select("id").eq("title_id", harbor).order("id").limit(6),
  ) as { id: number }[];
  must(
    await db.rpc("save_top5", {
      p_title_id: harbor,
      p_picks: episodeIndexes.map((i) => ({ episode_id: episodes[i]?.id, note: null })),
    }),
  );
}

export const INTERMISSION_TMDB = 900000001;

/** Sets the signed-in person's display name. */
export async function setDisplayName(db: SupabaseClient, displayName: string) {
  const { data: auth } = await db.auth.getUser();
  must(
    await db
      .from("profiles")
      .update({ display_name: displayName })
      .eq("id", auth.user?.id ?? ""),
  );
}

/** Deletes one of the signed-in person's logs (for a shared account like the staff one). */
export async function deleteLog(db: SupabaseClient, logId: number) {
  must(await db.from("logs").delete().eq("id", logId));
}

/** The seeded accounts (supabase/seed.sql). Their passwords exist only in the local database. */
export const SEED_STAFF = "e2e_staff@example.test";
export const SEED_SUPPORTER = { email: "supporter@example.test", username: "seedsupporter" };
/** Has a username and nothing to do with anyone else. */
export const SEED_VETERAN = "e2e_veteran@example.test";
/** Has a billing account, but is not a supporter. */
export const SEED_LAPSED = "lapsed@example.test";
const SEED_PASSWORD = "password123";

/** A database client signed in as a seeded account, without a browser. */
export async function seedDb(email: string): Promise<SupabaseClient> {
  const { url, anonKey } = supabaseSettings();
  const db = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await db.auth.signInWithPassword({ email, password: SEED_PASSWORD });
  if (error) throw new Error(error.message);
  return db;
}

/**
 * A browser window signed in as a seeded account. It writes the same session cookies the site
 * does, so tests running at once don't use up each other's email codes.
 */
export async function seedWindow(browser: Browser, email: string) {
  const { url, anonKey } = supabaseSettings();
  const cookies = new Map<string, string>();
  const client = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (all) => all.forEach(({ name, value }) => cookies.set(name, value)),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: SEED_PASSWORD });
  if (error) throw new Error(error.message);
  await expect.poll(() => cookies.size).toBeGreaterThan(0);
  const context = await browser.newContext();
  await context.addCookies(
    [...cookies]
      .filter(([, value]) => value !== "")
      .map(([name, value]) => ({ name, value, domain: "127.0.0.1", path: "/" })),
  );
  return { context, page: await context.newPage() };
}

// Runs against the LOCAL Supabase stack with its Edge Functions served (plain `supabase start`
// serves them). Needs SUPABASE_URL and SUPABASE_ANON_KEY (see `supabase status -o env`).
// No TMDB token is needed: without one the catalog function works from local data only, and these
// checks use the fictional titles from supabase/seed.sql.
// Run with: pnpm --filter @screenbuff/db test:integration
import { FunctionsHttpError } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_ANON_KEY to the local stack values (see `supabase status -o env`: API_URL and ANON_KEY).",
  );
}

describe("catalog edge function (local stack)", () => {
  let alice: ScreenbuffClient;

  beforeAll(async () => {
    alice = createScreenbuffClient({
      SUPABASE_URL: url!,
      SUPABASE_ANON_KEY: anonKey!,
      AUTH_APPLE_ENABLED: false,
      AUTH_GOOGLE_ENABLED: false,
      SITE_URL: "https://screenbuff.vercel.app",
      SITE_INDEXING: false,
    });
    const { error } = await alice.auth.signInWithPassword({
      email: "alice@example.test",
      password: "password123",
    });
    if (error) throw error;
  });

  afterAll(async () => {
    await alice?.auth.signOut({ scope: "local" });
  });

  it("search finds the seeded show", async () => {
    const { data, error } = await alice.functions.invoke("catalog", {
      body: { action: "search", q: "harbor" },
    });
    expect(error).toBeNull();
    const results = (
      data as {
        results: {
          kind: string;
          media_type?: string;
          tmdb_id: number;
          name: string;
          year: number | null;
        }[];
      }
    ).results;
    expect(results[0]).toMatchObject({
      kind: "title",
      media_type: "tv",
      tmdb_id: 900000002,
      name: "Harbor Lights",
      year: 2025,
    });
  });

  it("ensure_title returns the seeded film's id", async () => {
    const { data: row, error: rowError } = await alice
      .from("titles")
      .select("id")
      .eq("media_type", "movie")
      .eq("tmdb_id", 900000001)
      .single();
    expect(rowError).toBeNull();
    const { data, error } = await alice.functions.invoke("catalog", {
      body: { action: "ensure_title", media_type: "movie", tmdb_id: 900000001 },
    });
    expect(error).toBeNull();
    expect(data).toEqual({ status: "ok", title_id: row!.id });
  });

  it("rejects a bad id with 400", async () => {
    const { error } = await alice.functions.invoke("catalog", {
      body: { action: "ensure_title", media_type: "movie", tmdb_id: -1 },
    });
    expect(error).toBeInstanceOf(FunctionsHttpError);
    const res = (error as FunctionsHttpError).context as Response;
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_request" });
  });

  // verify_jwt is off for catalog (supabase/config.toml): it works with just the public app key
  // and no signed-in token, so new-style publishable keys (not JWTs) don't get a 401.
  it("catalog answers without an Authorization header", async () => {
    const res = await fetch(`${url}/functions/v1/catalog`, {
      method: "POST",
      headers: { apikey: anonKey!, "content-type": "application/json" },
      body: JSON.stringify({ action: "search", q: "harbor" }),
    });
    expect(res.status).toBe(200);
    const { results } = (await res.json()) as { results: { name: string }[] };
    expect(results[0]?.name).toBe("Harbor Lights");
  });

  it("catalog-refresh refuses a call without the cron secret", async () => {
    const res = await fetch(`${url}/functions/v1/catalog-refresh`, {
      method: "POST",
      headers: { "x-cron-secret": "not-the-secret" },
    });
    expect(res.status).toBe(401);
  });
});

// Runs against the LOCAL Supabase stack with the `import` Edge Function served (see
// import-worker.integration.test.ts). Needs SUPABASE_URL and SUPABASE_ANON_KEY.
// Run with: pnpm --filter @screenbuff/db test:integration
import type { ImportBundle } from "@screenbuff/importers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";
import { claimUsername, deleteMyAccount } from "./profile";
import {
  cancelImport,
  getImportProgress,
  getLatestImport,
  getUnmatched,
  ImportError,
  importSummary,
  matchItem,
  skipItem,
  startImport,
  type ImportProgress,
} from "./imports";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_ANON_KEY to the local stack values (see `supabase status -o env`: API_URL and ANON_KEY).",
  );
}

async function newUser(): Promise<ScreenbuffClient> {
  const client = createScreenbuffClient({
    SUPABASE_URL: url!,
    SUPABASE_ANON_KEY: anonKey!,
    AUTH_APPLE_ENABLED: false,
    AUTH_GOOGLE_ENABLED: false,
    SITE_URL: "https://screenbuff.vercel.app",
    SITE_INDEXING: false,
  });
  const tag = Math.random().toString(36).slice(2, 10);
  const { error } = await client.auth.signUp({
    email: `imph_${tag}@example.test`,
    password: "password123",
  });
  if (error) throw error;
  await claimUsername(client, `imph_${tag}`);
  return client;
}

type Title = { media: "movie" | "tv"; name: string; year: number | null };
const LI: Title = { media: "movie", name: "The Long Intermission", year: 2026 };
const HARBOR: Title = { media: "tv", name: "Harbor Lights", year: 2025 };
const log = (ref: string, title: Title) => ({
  kind: "log" as const,
  ref,
  title,
  watchedOn: "2026-03-01",
  dated: true,
  rating: 4,
  review: null,
  rewatch: false,
  liked: false,
});

/** Seeded titles only, so the worker finds them in the local catalog. */
const bundle = (items: ImportBundle["items"]): ImportBundle => ({
  source: "letterboxd",
  items,
  lists: [],
  skipped: [],
});

async function waitFor(
  client: ScreenbuffClient,
  jobId: number,
  done: (p: ImportProgress) => boolean,
): Promise<ImportProgress> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const p = await getImportProgress(client, jobId);
    if (done(p)) return p;
    if (Date.now() > deadline) throw new Error(`import ${jobId} still ${p.status} after 60 s`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

describe("import helpers (local stack)", { timeout: 120_000 }, () => {
  let client: ScreenbuffClient;
  let other: ScreenbuffClient;
  let liId: number;

  beforeAll(async () => {
    client = await newUser();
    other = await newUser();
    const { data, error } = await client
      .from("titles")
      .select("id")
      .eq("media_type", "movie")
      .eq("tmdb_id", 900000001)
      .single();
    if (error) throw error;
    liId = data.id;
  });

  afterAll(async () => {
    // Delete the throwaway accounts so their imported ratings don't show on the
    // seeded titles in later tests (the web end-to-end tests share this database).
    if (client) await deleteMyAccount(client);
    if (other) await deleteMyAccount(other);
  });

  it("nothing imported yet: no latest import", async () => {
    expect(await getLatestImport(client)).toBeNull();
  });

  it("starts at once, then the background work finishes and the summary says so", async () => {
    const jobId = await startImport(
      client,
      bundle([log("letterboxd:diary:h1", LI), log("letterboxd:diary:h2", HARBOR)]),
    );
    expect(await getLatestImport(client)).toBe(jobId);
    const p = await waitFor(client, jobId, (x) => x.status === "done");
    expect(p).toEqual({ status: "done", total: 2, applied: 2, skipped: 0, unmatched: 0 });
    expect(importSummary(p)).toBe("Done! 2 added to Screenbuff.");
  });

  it("refuses a second import while one is active (import_running), and cancel stops it", async () => {
    // The raw call starts a job without kicking it, so it stays queued for this test.
    const { data: active, error } = await client.rpc("start_import", {
      p_source: "letterboxd",
      p_items: [log("letterboxd:diary:active", LI)],
      p_lists: [],
    });
    if (error) throw error;
    const err = await startImport(client, bundle([log("letterboxd:diary:x", LI)])).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ImportError);
    expect((err as ImportError).code).toBe("import_running");

    await cancelImport(client, active);
    const p = await getImportProgress(client, active);
    expect(p.status).toBe("cancelled");
    expect(importSummary(p)).toBe("Import stopped.");
  });

  it("another person's job is not found", async () => {
    const jobId = (await getLatestImport(client))!;
    await expect(getImportProgress(other, jobId)).rejects.toMatchObject({ code: "not_found" });
    await expect(cancelImport(other, jobId)).rejects.toMatchObject({ code: "not_found" });
    expect(await getUnmatched(other, jobId)).toEqual([]);
  });

  it("lists unmatched items; match finishes one in the background, skip drops the other", async () => {
    // No year, so the worker never searches TMDB for these.
    const jobId = await startImport(
      client,
      bundle([
        log("letterboxd:diary:u1", { media: "movie", name: "No Such Film One", year: null }),
        log("letterboxd:diary:u2", { media: "tv", name: "No Such Show Two", year: null }),
      ]),
    );
    const finished = await waitFor(client, jobId, (x) => x.status === "done");
    expect(finished).toMatchObject({ applied: 0, unmatched: 2 });
    expect(importSummary(finished)).toBe("Done! 0 added to Screenbuff. 2 need a hand.");

    const unmatched = await getUnmatched(client, jobId);
    expect(unmatched.map(({ name, year, media }) => ({ name, year, media }))).toEqual([
      { name: "No Such Film One", year: null, media: "movie" },
      { name: "No Such Show Two", year: null, media: "tv" },
    ]);

    await matchItem(client, unmatched[0]!.id, liId);
    await skipItem(client, unmatched[1]!.id);
    const after = await waitFor(client, jobId, (x) => x.status === "done" && x.applied === 1);
    expect(after).toMatchObject({ applied: 1, skipped: 1, unmatched: 0 });
    expect(await getUnmatched(client, jobId)).toEqual([]);

    // Already settled: a second match or skip is refused.
    await expect(skipItem(client, unmatched[0]!.id)).rejects.toMatchObject({
      code: "not_unmatched",
    });
  });

  it("matching a title that does not exist is title_not_found", async () => {
    const jobId = await startImport(
      client,
      bundle([
        log("letterboxd:diary:u3", { media: "movie", name: "No Such Film Three", year: null }),
      ]),
    );
    await waitFor(client, jobId, (x) => x.status === "done");
    const [item] = await getUnmatched(client, jobId);
    await expect(matchItem(client, item!.id, 2_000_000_000)).rejects.toMatchObject({
      code: "title_not_found",
    });
  });
});

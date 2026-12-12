// Runs against the LOCAL Supabase stack with the `import` Edge Function served (plain
// `supabase start` serves it; or `pnpm exec supabase functions serve import`). Needs SUPABASE_URL
// and SUPABASE_ANON_KEY (see `supabase status -o env`). No TMDB token is needed: every item below
// names a title from supabase/seed.sql, which the worker finds in the local catalog.
// Run with: pnpm --filter @screenbuff/db test:integration
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";
import { getFeed } from "./feed";
import { getNotifications } from "./notifications";
import { claimUsername, deleteMyAccount } from "./profile";
import { followUser } from "./social";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_ANON_KEY to the local stack values (see `supabase status -o env`: API_URL and ANON_KEY).",
  );
}

// Fresh throwaway people each run, so the seeded users' diaries stay as other tests expect.
async function newUser(): Promise<{ client: ScreenbuffClient; id: string; username: string }> {
  const client = createScreenbuffClient({
    SUPABASE_URL: url!,
    SUPABASE_ANON_KEY: anonKey!,
    AUTH_APPLE_ENABLED: false,
    AUTH_GOOGLE_ENABLED: false,
    SITE_URL: "https://screenbuff.vercel.app",
    SITE_INDEXING: false,
  });
  const tag = Math.random().toString(36).slice(2, 10);
  const { data, error } = await client.auth.signUp({
    email: `import_${tag}@example.test`,
    password: "password123",
  });
  if (error) throw error;
  const username = `imp_${tag}`;
  await claimUsername(client, username);
  return { client, id: data.user!.id, username };
}

const LI = { media: "movie", name: "The Long Intermission", year: 2026 };
const AMELIE = { media: "movie", name: "Amélie Rêve", year: 2025 };
const HARBOR = { media: "tv", name: "Harbor Lights", year: 2025 };
type Title = { media: string; name: string; year: number | null };
const log = (
  ref: string,
  title: Title,
  extra: Record<string, string | number | boolean | null> = {},
) => ({
  kind: "log",
  ref,
  title,
  watchedOn: "2026-03-01",
  dated: true,
  rating: 4,
  review: null,
  rewatch: false,
  liked: false,
  ...extra,
});

/** A small Letterboxd-style import made only of seeded titles. */
const FIXTURE = {
  items: [
    log("letterboxd:diary:https://boxd.it/t1", LI, { rating: 4.5 }),
    log("letterboxd:diary:https://boxd.it/t2", AMELIE, { review: "Dreamy." }),
    log("letterboxd:ratings:https://boxd.it/t3", LI, { dated: false, rating: 1 }),
    {
      kind: "watchlist",
      ref: "letterboxd:watchlist:https://boxd.it/t4",
      title: HARBOR,
      addedOn: "2026-02-01",
    },
    { kind: "favorite", ref: "letterboxd:profile:https://boxd.it/t1", title: LI, position: 1 },
    {
      kind: "list_entry",
      ref: "letterboxd:list:night-shift:1:https://boxd.it/t1",
      title: LI,
      listKey: "night-shift",
      position: 1,
      note: null,
    },
    {
      kind: "list_entry",
      ref: "letterboxd:list:night-shift:2:https://boxd.it/t2",
      title: AMELIE,
      listKey: "night-shift",
      position: 2,
      note: "Second",
    },
  ],
  lists: [{ key: "night-shift", name: "Night Shift", description: "Films for after midnight." }],
};

async function startImport(client: ScreenbuffClient): Promise<number> {
  const { data, error } = await client.rpc("start_import", {
    p_source: "letterboxd",
    p_items: FIXTURE.items,
    p_lists: FIXTURE.lists,
  });
  if (error) throw error;
  return data;
}

/** Asks the import function to work on a job, as the signed-in person. */
async function kick(client: ScreenbuffClient, jobId: number): Promise<Response> {
  const { data } = await client.auth.getSession();
  return fetch(`${url}/functions/v1/import`, {
    method: "POST",
    headers: {
      apikey: anonKey!,
      Authorization: `Bearer ${data.session!.access_token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ job_id: jobId }),
  });
}

async function status(client: ScreenbuffClient, jobId: number) {
  const { data, error } = await client.rpc("import_status", { p_job: jobId });
  if (error) throw error;
  return data[0]!;
}

/** Waits for the background work to finish the job. */
async function waitForDone(client: ScreenbuffClient, jobId: number) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const s = await status(client, jobId);
    if (s.status === "done") return s;
    if (Date.now() > deadline) throw new Error(`import ${jobId} still ${s.status} after 60 s`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Kicks the job (it answers at once and works in the background), then waits for it. */
async function runToDone(client: ScreenbuffClient, jobId: number) {
  const res = await kick(client, jobId);
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ state: "accepted" });
  return waitForDone(client, jobId);
}

async function itemStatuses(client: ScreenbuffClient, jobId: number) {
  const { data, error } = await client
    .from("import_items")
    .select("ref, status, skip_reason")
    .eq("job_id", jobId)
    .order("id");
  if (error) throw error;
  return data;
}

async function myLogs(client: ScreenbuffClient, userId: string) {
  const { data, error } = await client
    .from("logs")
    .select("id, title_id, rating, review, source, updated_at")
    .eq("user_id", userId)
    .order("id");
  if (error) throw error;
  return data;
}

// Each kick waits while the function works through the job.
describe("import worker (local stack)", { timeout: 120_000 }, () => {
  let importer: Awaited<ReturnType<typeof newUser>>;
  let follower: Awaited<ReturnType<typeof newUser>>;
  let liId: number;
  let appLogId: number;

  beforeAll(async () => {
    importer = await newUser();
    follower = await newUser();
    expect(await followUser(follower.client, importer.username)).toBe("accepted");
    const { data: title, error } = await importer.client
      .from("titles")
      .select("id")
      .eq("media_type", "movie")
      .eq("tmdb_id", 900000001)
      .single();
    if (error) throw error;
    liId = title.id;
    // A log the person made in the app before importing.
    const { data: appLog, error: logError } = await importer.client
      .from("logs")
      .insert({
        user_id: importer.id,
        title_id: liId,
        kind: "movie",
        watched_on: "2026-01-15",
        rating: 2,
        review: "Mine, from the app.",
      })
      .select("id")
      .single();
    if (logError) throw logError;
    appLogId = appLog.id;
  });

  afterAll(async () => {
    // Delete the throwaway accounts so their imported ratings don't show on the
    // seeded titles in later tests (the web end-to-end tests share this database).
    if (importer) await deleteMyAccount(importer.client);
    if (follower) await deleteMyAccount(follower.client);
  });

  it("kick_rejects_other_users_job", async () => {
    const jobId = await startImport(importer.client);
    const res = await kick(follower.client, jobId);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    // Nothing was written for anyone.
    expect((await itemStatuses(importer.client, jobId)).every((i) => i.status === "pending")).toBe(
      true,
    );
    const { error } = await importer.client.rpc("cancel_import", { p_job: jobId });
    if (error) throw error;
  });

  it("a kick answers 202 quickly and the work finishes in the background", async () => {
    // 300 films that match nothing. No year, so the worker never searches TMDB for them (a local
    // run with a TMDB token stays quick too).
    const items = Array.from({ length: 300 }, (_, i) =>
      log(`letterboxd:diary:slow-${i}`, { media: "movie", name: `No Such Film ${i}`, year: null }),
    );
    const { data: jobId, error } = await importer.client.rpc("start_import", {
      p_source: "letterboxd",
      p_items: items,
      p_lists: [],
    });
    if (error) throw error;
    const started = Date.now();
    const res = await kick(importer.client, jobId);
    const answeredIn = Date.now() - started;
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ state: "accepted" });
    expect(answeredIn).toBeLessThan(5_000);
    // The work still finishes in the background.
    expect(await waitForDone(importer.client, jobId)).toMatchObject({
      status: "done",
      total: 300,
      unmatched: 300,
    });
  });

  it("refuses a kick without a signed-in token", async () => {
    const res = await fetch(`${url}/functions/v1/import`, {
      method: "POST",
      headers: { apikey: anonKey!, "content-type": "application/json" },
      body: JSON.stringify({ job_id: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it("refuses a background call with the wrong cron secret", async () => {
    const res = await fetch(`${url}/functions/v1/import`, {
      method: "POST",
      headers: { "x-cron-secret": "not-the-secret" },
    });
    expect(res.status).toBe(401);
  });

  it("imported_log_not_in_feed_or_notifications", async () => {
    const feedBefore = await getFeed(follower.client);
    const followerNotesBefore = await getNotifications(follower.client);
    const importerNotesBefore = await getNotifications(importer.client);

    const jobId = await startImport(importer.client);
    const status = await runToDone(importer.client, jobId);
    expect(status).toMatchObject({
      status: "done",
      total: 7,
      applied: 6,
      skipped: 1,
      unmatched: 0,
    });
    expect(status.finished_at).not.toBeNull();

    const logs = await myLogs(importer.client, importer.id);
    expect(logs.map((l) => l.source)).toEqual(["app", "import", "import"]);

    expect(await getFeed(follower.client)).toEqual(feedBefore);
    expect(await getNotifications(follower.client)).toEqual(followerNotesBefore);
    expect(await getNotifications(importer.client)).toEqual(importerNotesBefore);
  });

  it("reimport_adds_nothing_new", async () => {
    const before = await myLogs(importer.client, importer.id);
    const appLogBefore = before.find((l) => l.id === appLogId);
    expect(appLogBefore).toMatchObject({ rating: 2, review: "Mine, from the app.", source: "app" });

    const jobId = await startImport(importer.client);
    const status = await runToDone(importer.client, jobId);
    expect(status).toMatchObject({
      status: "done",
      total: 7,
      applied: 0,
      skipped: 7,
      unmatched: 0,
    });
    const items = await itemStatuses(importer.client, jobId);
    expect(items.every((i) => i.status === "skipped")).toBe(true);

    // Same logs, and the one made in the app is exactly as it was.
    expect(await myLogs(importer.client, importer.id)).toEqual(before);
    const { data: lists } = await importer.client
      .from("lists")
      .select("name, list_entries(title_id)")
      .eq("owner_id", importer.id);
    expect(lists).toHaveLength(1);
    expect(lists![0]!.name).toBe("Night Shift");
    expect(lists![0]!.list_entries).toHaveLength(2);
  });
});

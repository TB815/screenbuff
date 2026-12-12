// Runs against the LOCAL Supabase stack (needs SUPABASE_URL and SUPABASE_ANON_KEY; see
// `supabase status -o env`). Uses the seeded show Harbor Lights (tmdb 900000002) and users alice/bob.
// Run with: pnpm --filter @screenbuff/db test:integration
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";
import { ensureTitle, getBestEpisodes, getTitle, searchCatalog } from "./catalog";
import { deleteLog, getDiary, getMyLogsForTitle, saveLog } from "./logs";
import { getTop5, saveTop5 } from "./top5";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_ANON_KEY to the local stack values (see `supabase status -o env`: API_URL and ANON_KEY).",
  );
}

async function signedIn(email: string): Promise<ScreenbuffClient> {
  const client = createScreenbuffClient({
    SUPABASE_URL: url!,
    SUPABASE_ANON_KEY: anonKey!,
    AUTH_APPLE_ENABLED: false,
    AUTH_GOOGLE_ENABLED: false,
    SITE_URL: "https://screenbuff.vercel.app",
    SITE_INDEXING: false,
  });
  const { error } = await client.auth.signInWithPassword({ email, password: "password123" });
  if (error) throw error;
  return client;
}

describe("logging and Top 5 (local stack)", () => {
  let alice: ScreenbuffClient;
  let bob: ScreenbuffClient;
  let titleId: number;
  let episodeIds: number[];
  let logId: number;

  beforeAll(async () => {
    alice = await signedIn("alice@example.test");
    bob = await signedIn("bob@example.test");
    const ensured = await ensureTitle(alice, "tv", 900000002);
    if (ensured.status !== "ok") throw new Error("seed show missing");
    titleId = ensured.title_id;
    // Start clean in case an earlier run left a log behind.
    for (const l of await getMyLogsForTitle(alice, titleId)) await deleteLog(alice, l.id);
    for (const l of await getMyLogsForTitle(bob, titleId)) await deleteLog(bob, l.id);
  });

  afterAll(async () => {
    for (const l of await getMyLogsForTitle(alice, titleId)) await deleteLog(alice, l.id);
    await alice?.auth.signOut({ scope: "local" });
    await bob?.auth.signOut({ scope: "local" });
  });

  it("finds the seeded show by search", async () => {
    const results = await searchCatalog(alice, "harbor");
    expect(results[0]).toMatchObject({ kind: "title", name: "Harbor Lights" });
  });

  it("getTitle returns genres, cast and crew with people, and seasons with episodes", async () => {
    const title = await getTitle(alice, "tv", 900000002);
    expect(title).not.toBeNull();
    expect(title!.name).toBe("Harbor Lights");
    expect(title!.seasons.length).toBeGreaterThan(0);
    episodeIds = title!.seasons.flatMap((s) => s.episodes.map((e) => e.id));
    expect(episodeIds.length).toBeGreaterThanOrEqual(2);
    expect(await getTitle(alice, "tv", 1)).toBeNull();
  });

  it("alice logs the show at 4.5, saves a Top 5, and Best Episodes lists it", async () => {
    const log = await saveLog(alice, {
      titleId,
      kind: "show",
      watchedOn: "2026-11-01",
      rating: 4.5,
      review: "Moody and lovely.",
      containsSpoilers: false,
      isRewatch: false,
      liked: true,
    });
    logId = log.id;
    expect(log.rating).toBe(4.5);

    await saveTop5(alice, titleId, [
      { episodeId: episodeIds[0]!, note: "the pilot" },
      { episodeId: episodeIds[1]!, note: null },
    ]);
    const mine = await getTop5(alice, logId);
    expect(mine.map((p) => p.episode_id)).toEqual([episodeIds[0], episodeIds[1]]);

    const best = await getBestEpisodes(alice, titleId);
    const ids = best.map((b) => b.episode_id);
    expect(ids).toContain(episodeIds[0]);
    expect(ids).toContain(episodeIds[1]);
  });

  it("editing with existingLogId updates the same row", async () => {
    const updated = await saveLog(
      alice,
      {
        titleId,
        kind: "show",
        watchedOn: "2026-11-01",
        rating: 4,
        review: "Moody and lovely.",
        containsSpoilers: false,
        isRewatch: false,
        liked: true,
      },
      logId,
    );
    expect(updated.id).toBe(logId);
    expect(updated.rating).toBe(4);
  });

  it("bob can't save a Top 5 without a review", async () => {
    await expect(
      saveTop5(bob, titleId, [{ episodeId: episodeIds[0]!, note: null }]),
    ).rejects.toMatchObject({ reason: "needs_review" });
  });

  it("getDiary returns the log with its title name", async () => {
    const { data: me } = await alice.auth.getUser();
    const diary = await getDiary(alice, me.user!.id, { limit: 10 });
    const entry = diary.find((d) => d.id === logId);
    expect(entry?.title.name).toBe("Harbor Lights");
  });
});

describe("diary paging (local stack)", () => {
  let alice: ScreenbuffClient;
  let movieId: number;

  // Only this test's own logs: alice has a seeded review of the same film.
  const DAY = "2026-10-10";
  async function deleteOwnLogs() {
    for (const l of await getMyLogsForTitle(alice, movieId)) {
      if (l.watched_on === DAY) await deleteLog(alice, l.id);
    }
  }

  beforeAll(async () => {
    alice = await signedIn("alice@example.test");
    const ensured = await ensureTitle(alice, "movie", 900000003);
    if (ensured.status !== "ok") throw new Error("seed movie missing");
    movieId = ensured.title_id;
    await deleteOwnLogs();
  });

  afterAll(async () => {
    await deleteOwnLogs();
    await alice?.auth.signOut({ scope: "local" });
  });

  it("pages through same-day logs without skipping or repeating any", async () => {
    for (let i = 0; i < 3; i++) {
      await saveLog(alice, {
        titleId: movieId,
        kind: "movie",
        watchedOn: DAY,
        rating: 3,
        review: null,
        containsSpoilers: false,
        isRewatch: i > 0,
        liked: false,
      });
    }
    const { data: me } = await alice.auth.getUser();
    const userId = me.user!.id;
    const all = (await getDiary(alice, userId, { limit: 50 })).map((d) => d.id);

    const paged: number[] = [];
    let before: { watchedOn: string; id: number } | undefined;
    for (;;) {
      const page = await getDiary(alice, userId, { before, limit: 2 });
      if (page.length === 0) break;
      paged.push(...page.map((d) => d.id));
      const last = page[page.length - 1]!;
      before = { watchedOn: last.watched_on, id: last.id };
    }
    expect(paged).toEqual(all);
    expect(new Set(paged).size).toBe(paged.length);
  });
});

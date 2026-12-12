// Runs against the LOCAL Supabase stack (needs SUPABASE_URL and SUPABASE_ANON_KEY; see
// `supabase status -o env`). Uses the seeded show Harbor Lights (tmdb 900000002), users alice and
// bob, the established account "veteran" and the staff account "staffer" (all in supabase/seed.sql).
// Run with: pnpm --filter @screenbuff/db test:integration
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";
import { deleteComment, getComments, postComment } from "./comments";
import { deleteLog, saveLog } from "./logs";
import {
  act,
  dismiss,
  getCase,
  getOpenCount,
  getQueue,
  getRecent,
  isStaff,
  undo,
} from "./moderation";
import { getProfileAccess } from "./profile-access";
import { claimUsername, getMyProfile } from "./profile";
import { getReview } from "./reviews";
import {
  SafetyError,
  addMutedWord,
  blockUser,
  getCommentPermission,
  getMutedWords,
  getNotices,
  getMyStanding,
  hideComment,
  listBlocked,
  listMuted,
  markNoticesSeen,
  muteUser,
  removeMutedWord,
  reportContent,
  safetyErrorCopy,
  setCommentPermission,
  unblockUser,
  unmuteUser,
} from "./safety";
import { unfollowUser } from "./social";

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

const REVIEW = "Safety test review: a very rude opinion.";

describe("safety tools and moderation (local stack)", () => {
  let alice: ScreenbuffClient;
  let bob: ScreenbuffClient;
  let veteran: ScreenbuffClient;
  let staff: ScreenbuffClient;
  let bobName: string;
  let logId: number;
  let titleId: number;

  beforeAll(async () => {
    alice = await signedIn("alice@example.test");
    bob = await signedIn("bob@example.test");
    veteran = await signedIn("e2e_veteran@example.test");
    staff = await signedIn("e2e_staff@example.test");
    const bobProfile = await getMyProfile(bob);
    // Other test files rename bob, so ask rather than assume (and claim a name if he has none).
    bobName = (
      bobProfile!.username ? bobProfile! : await claimUsername(bob, `bob_${Date.now() % 100000}`)
    ).username!;
    // Look the seeded title up directly (ensureTitle needs the Edge Functions, which CI serves).
    const { data: title, error } = await alice
      .from("titles")
      .select("id")
      .eq("tmdb_id", 900000002)
      .eq("media_type", "tv")
      .single();
    if (error) throw error;
    titleId = title.id;
    await unfollowUser(bob, "alice").catch(() => undefined);
    logId = (
      await saveLog(alice, {
        titleId,
        kind: "show",
        watchedOn: "2026-11-02",
        rating: 2,
        review: REVIEW,
        containsSpoilers: false,
        isRewatch: false,
        liked: false,
      })
    ).id;
  });

  afterAll(async () => {
    await unblockUser(bob, "alice").catch(() => undefined);
    await unblockUser(alice, bobName).catch(() => undefined);
    await unmuteUser(bob, "alice").catch(() => undefined);
    await setCommentPermission(alice, "everyone").catch(() => undefined);
    for (const w of await getMutedWords(bob).catch(() => [])) await removeMutedWord(bob, w);
    if (logId) await deleteLog(alice, logId).catch(() => undefined);
    for (const c of [alice, bob, veteran, staff]) await c?.auth.signOut({ scope: "local" });
  });

  it("only the staff account is staff, and everyone else is refused the queue", async () => {
    expect(await isStaff(staff)).toBe(true);
    expect(await isStaff(bob)).toBe(false);
    await expect(getQueue(bob)).rejects.toMatchObject({ name: "SafetyError", reason: "forbidden" });
    await expect(getOpenCount(bob)).rejects.toBeInstanceOf(SafetyError);
    await expect(
      act(bob, `review:${logId}`, { remove: true, strike: null, reason: "x" }),
    ).rejects.toBeInstanceOf(SafetyError);
  });

  it("mutes and blocks people and lists them", async () => {
    await muteUser(bob, "alice");
    expect((await listMuted(bob)).map((p) => p.username)).toContain("alice");
    await unmuteUser(bob, "alice");
    expect((await listMuted(bob)).map((p) => p.username)).not.toContain("alice");
    await expect(muteUser(bob, bobName)).rejects.toMatchObject({ reason: "cannot_mute_self" });
    await expect(blockUser(bob, bobName)).rejects.toMatchObject({ reason: "cannot_block_self" });
    await expect(blockUser(bob, "nobody_here")).rejects.toMatchObject({ reason: "user_not_found" });

    expect(
      (await getProfileAccess(bob, "alice", (await getMyProfile(bob))!.id))?.relationship,
    ).toBe("ok");
    await blockUser(bob, "alice");
    expect((await listBlocked(bob)).map((p) => p.username)).toContain("alice");
    const mine = await getProfileAccess(bob, "alice", (await getMyProfile(bob))!.id);
    expect(mine).toMatchObject({ relationship: "blocked_by_me", canSee: false });
    const theirs = await getProfileAccess(alice, bobName, (await getMyProfile(alice))!.id);
    expect(theirs).toMatchObject({ relationship: "unavailable", canSee: false });
    expect(await getReview(bob, logId)).toBeNull();
    await unblockUser(bob, "alice");
    expect((await getReview(bob, logId))?.logId).toBe(logId);
  });

  it("keeps a muted-word list", async () => {
    await addMutedWord(bob, "Twist Ending");
    await addMutedWord(bob, "twist ending"); // same word again changes nothing
    expect(await getMutedWords(bob)).toEqual(["Twist Ending"]);
    await removeMutedWord(bob, "twist ending");
    expect(await getMutedWords(bob)).toEqual([]);
  });

  it("limits who can comment, with the owner's name in the message", async () => {
    expect(await getCommentPermission(alice)).toBe("everyone");
    await setCommentPermission(alice, "following");
    expect(await getCommentPermission(alice)).toBe("following");
    const error = await postComment(bob, { logId }, "hello").catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "SafetyError", reason: "comments_limited" });
    expect(safetyErrorCopy(error, { ownerName: "Alice" })).toBe(
      "Only people Alice follows can comment.",
    );
    await setCommentPermission(alice, "everyone");
  });

  it("lets the owner hide a comment from everyone but its author", async () => {
    const commentId = await postComment(bob, { logId }, "a comment to hide");
    try {
      await expect(hideComment(bob, commentId, true)).rejects.toMatchObject({
        reason: "forbidden",
      });
      await hideComment(alice, commentId, true);
      expect((await getComments(veteran, { logId })).map((c) => c.id)).not.toContain(commentId);
      expect((await getComments(bob, { logId })).map((c) => c.id)).toContain(commentId);
      await hideComment(alice, commentId, false);
      expect((await getComments(veteran, { logId })).map((c) => c.id)).toContain(commentId);
    } finally {
      await deleteComment(bob, commentId);
    }
  });

  it("report -> queue -> act -> notice -> undo", async () => {
    await expect(
      reportContent(alice, { kind: "review", id: logId }, "spam", null),
    ).rejects.toMatchObject({
      reason: "cannot_report_own",
    });
    await reportContent(bob, { kind: "review", id: logId }, "harassment", "  rude  ");
    await reportContent(bob, { kind: "review", id: logId }, "harassment", null); // a repeat does nothing
    await reportContent(veteran, { kind: "review", id: logId }, "spam", null);

    const key = `review:${logId}`;
    const queue = await getQueue(staff);
    const card = queue.find((q) => q.key === key);
    expect(card).toMatchObject({
      kind: "review",
      authorUsername: "alice",
      reportCount: 2,
      score: 65,
      topReason: "harassment",
    });
    expect(await getOpenCount(staff)).toBeGreaterThanOrEqual(1);

    const detail = await getCase(staff, key);
    expect(detail.suggestedAction).toBe("warn");
    expect(detail.reports.map((r) => r.reporterUsername).sort()).toEqual(
      ["veteran", bobName].sort(),
    );
    expect(detail.reports.find((r) => r.reporterUsername === bobName)?.note).toBe("rude");
    expect(detail.author).toMatchObject({ username: "alice", strikes12Months: 0 });

    await act(staff, key, { remove: true, strike: "warn", reason: "harassment" });
    expect((await getQueue(staff)).some((q) => q.key === key)).toBe(false);

    // The review text is gone for everyone, and alice is told why.
    expect((await getReview(bob, logId))?.review ?? null).toBeNull();
    const notices = await getNotices(alice);
    expect(notices[0]?.message).toContain("Harbor Lights");
    expect(notices[0]?.message).toContain("support@screenbuff.app");
    await markNoticesSeen(alice);
    expect((await getMyStanding(alice)).standing).toBe("ok");

    const actions = (await getRecent(staff)).filter(
      (a) => a.username === "alice" && a.undoneAt === null && ["remove", "warn"].includes(a.action),
    );
    expect(actions.map((a) => a.action).sort()).toEqual(["remove", "warn"]);
    for (const a of actions) await undo(staff, a.id);

    expect((await getReview(bob, logId))?.review).toBe(REVIEW);
    await expect(undo(staff, actions[0]!.id)).rejects.toMatchObject({
      message: expect.stringContaining("already_undone"),
    });
  });

  it("dismisses a case without touching the review", async () => {
    await reportContent(bob, { kind: "review", id: logId }, "spoiler", null);
    const key = `review:${logId}`;
    expect((await getQueue(staff)).some((q) => q.key === key)).toBe(true);
    await dismiss(staff, key);
    expect((await getQueue(staff)).some((q) => q.key === key)).toBe(false);
    expect((await getReview(bob, logId))?.review).toBe(REVIEW);
  });

  it("reports a profile by username", async () => {
    await reportContent(bob, { kind: "profile", username: "alice" }, "other", null);
    const card = (await getQueue(staff)).find(
      (q) => q.kind === "profile" && q.authorUsername === "alice",
    );
    expect(card?.key).toMatch(/^profile:[0-9a-f-]{36}$/);
    await dismiss(staff, card!.key);
  });
});

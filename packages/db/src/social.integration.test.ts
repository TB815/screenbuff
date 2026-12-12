// Runs against the LOCAL Supabase stack (needs SUPABASE_URL and SUPABASE_ANON_KEY; see
// `supabase status -o env`). Uses the seeded show Harbor Lights (tmdb 900000002) and users alice/bob.
// Run with: pnpm --filter @screenbuff/db test:integration
// (That script runs files one at a time as a safety net: these tests share the seeded users.)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";
import { ensureTitle, searchPeopleAndLists } from "./catalog";
import { claimUsername, getMyProfile, getProfileByUsername } from "./profile";
import {
  FollowError,
  answerFollowRequest,
  followUser,
  getFollowCounts,
  getFollowState,
  listFollowers,
  listFollowing,
  listFollowRequests,
  setAccountPrivate,
  unfollowUser,
} from "./social";
import { addToWatchlist, getWatchlist, isOnWatchlist, removeFromWatchlist } from "./watchlist";
import {
  addToList,
  answerListInvite,
  createList,
  deleteList,
  getList,
  getListInvites,
  getListsContaining,
  getSharedLists,
  getUserLists,
  inviteCollaborator,
  leaveList,
  likeList,
  ListError,
  removeCollaborator,
  unlikeList,
  updateList,
} from "./lists";
import { deleteComment, getComments, postComment, CommentError } from "./comments";
import {
  getNotificationSettings,
  getNotifications,
  markNotificationsRead,
  setNotificationSetting,
  unreadNotificationCount,
} from "./notifications";
import { getFeed } from "./feed";
import { deleteLog, getMyLogsForTitle, likeReview, saveLog, unlikeReview } from "./logs";
import { getReview } from "./reviews";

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

describe("follows, watchlist, lists, comments, notifications and feed (local stack)", () => {
  let alice: ScreenbuffClient;
  let bob: ScreenbuffClient;
  let aliceId: string;
  let bobId: string;
  let bobName: string; // profile.integration.test renames bob, so ask rather than assume
  let titleId: number;
  let listId: number;

  beforeAll(async () => {
    alice = await signedIn("alice@example.test");
    bob = await signedIn("bob@example.test");
    aliceId = (await getProfileByUsername(alice, "alice"))!.id;
    const bobProfile = await getMyProfile(bob);
    bobId = bobProfile!.id;
    bobName = (
      bobProfile!.username ? bobProfile! : await claimUsername(bob, `bob_${Date.now() % 100000}`)
    ).username!;
    const ensured = await ensureTitle(alice, "tv", 900000002);
    if (ensured.status !== "ok") throw new Error("seed show missing");
    titleId = ensured.title_id;
    await unfollowUser(bob, "alice");
    await removeFromWatchlist(bob, titleId);
  });

  afterAll(async () => {
    if (listId) await deleteList(alice, listId).catch(() => undefined);
    await setAccountPrivate(alice, false).catch(() => undefined);
    await unfollowUser(bob, "alice").catch(() => undefined);
    await removeFromWatchlist(bob, titleId).catch(() => undefined);
    await setNotificationSetting(alice, "list_like", true).catch(() => undefined);
    await alice?.auth.signOut({ scope: "local" });
    await bob?.auth.signOut({ scope: "local" });
  });

  it("bob follows alice and sees the state, counts and lists", async () => {
    expect(await getFollowState(bob, aliceId)).toBe("none");
    expect(await getFollowState(bob, bobId)).toBe("self");
    expect(await followUser(bob, "alice")).toBe("accepted");
    expect(await getFollowState(bob, aliceId)).toBe("accepted");
    expect((await getFollowCounts(alice, aliceId)).followers).toBeGreaterThanOrEqual(1);
    const followers = await listFollowers(alice, aliceId, 0);
    expect(followers.map((u) => u.username)).toContain(bobName);
    const following = await listFollowing(bob, bobId, 0);
    expect(following.map((u) => u.username)).toContain("alice");
  });

  it("maps follow errors to FollowError", async () => {
    await expect(followUser(bob, bobName)).rejects.toMatchObject({
      name: "FollowError",
      reason: "cannot_follow_self",
    });
    await expect(followUser(bob, "nobody_here")).rejects.toBeInstanceOf(FollowError);
  });

  it("keeps a watchlist", async () => {
    expect(await isOnWatchlist(bob, titleId)).toBe(false);
    await addToWatchlist(bob, titleId);
    await addToWatchlist(bob, titleId); // adding twice is fine
    expect(await isOnWatchlist(bob, titleId)).toBe(true);
    const cards = await getWatchlist(alice, bobId);
    expect(cards.map((c) => c.id)).toContain(titleId);
    expect(cards[0]?.addedAt).toBeTruthy();
    await removeFromWatchlist(bob, titleId);
    expect(await isOnWatchlist(bob, titleId)).toBe(false);
  });

  it("alice builds a list and bob comments on it", async () => {
    listId = await createList(alice, {
      name: "Harbor nights",
      description: null,
      ranked: false,
      collaborative: false,
    });
    await addToList(alice, listId, titleId, "cosy");
    const list = await getList(alice, listId);
    expect(list?.entries).toHaveLength(1);
    expect(list?.entries[0]).toMatchObject({ note: "cosy", addedBy: "alice" });
    expect(list?.entries[0]?.title.name).toBe("Harbor Lights");
    expect(list).toMatchObject({ canEdit: true, likeCount: 0, likedByMe: false });
    expect(list?.owner.username).toBe("alice");

    await expect(addToList(alice, listId, titleId, null)).rejects.toMatchObject({
      name: "ListError",
      reason: "duplicate",
    });
    await expect(addToList(bob, listId, titleId, null)).rejects.toBeInstanceOf(ListError);

    const seenByBob = await getList(bob, listId);
    expect(seenByBob).toMatchObject({ canEdit: false });

    const summaries = await getUserLists(bob, aliceId);
    const mine = summaries.find((s) => s.id === listId);
    expect(mine).toMatchObject({ name: "Harbor nights", count: 1 });
    expect(mine?.posters.length).toBeLessThanOrEqual(4);

    const containing = await getListsContaining(alice, titleId);
    expect(containing.find((c) => c.listId === listId)).toMatchObject({ contains: true });

    const commentId = await postComment(bob, { listId }, "@alice nice");
    const comments = await getComments(alice, { listId });
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({
      id: commentId,
      body: "@alice nice",
      canDelete: true,
    });
    expect(comments[0]?.author.username).toBe(bobName);
    expect((await getComments(bob, { listId }))[0]?.canDelete).toBe(true);

    const notes = await getNotifications(alice);
    const forList = notes.filter((n) => n.listId === listId);
    expect(forList.map((n) => n.kind)).toEqual(["comment"]); // no second "mention" for the owner
    expect(forList[0]).toMatchObject({ listName: "Harbor nights", href: `/list/${listId}` });
    expect(forList[0]?.actor.username).toBe(bobName);
    expect(await unreadNotificationCount(alice)).toBeGreaterThan(0);
    await markNotificationsRead(alice);
    expect(await unreadNotificationCount(alice)).toBe(0);

    await expect(postComment(bob, { listId }, "   ")).rejects.toMatchObject({
      name: "CommentError",
      reason: "empty",
    });
    await expect(postComment(bob, { listId }, "x".repeat(1001))).rejects.toBeInstanceOf(
      CommentError,
    );
    await deleteComment(alice, commentId); // the list's owner may delete it
    expect(await getComments(alice, { listId })).toHaveLength(0);
  });

  it("likes a list and respects notification settings", async () => {
    await setNotificationSetting(alice, "list_like", false);
    expect((await getNotificationSettings(alice)).list_like).toBe(false);
    expect((await getNotificationSettings(alice)).comment).toBe(true);
    await expect(likeList(alice, listId)).rejects.toMatchObject({
      name: "ListError",
      reason: "own_list",
    });
    await likeList(bob, listId);
    expect((await getList(bob, listId))?.likeCount).toBe(1);
    expect((await getList(bob, listId))?.likedByMe).toBe(true);
    const notes = await getNotifications(alice);
    expect(notes.some((n) => n.kind === "list_like" && n.listId === listId)).toBe(false);
    await unlikeList(bob, listId);
    expect((await getList(bob, listId))?.likeCount).toBe(0);
  });

  it("shows alice's new list in bob's feed", async () => {
    const feed = await getFeed(bob);
    const listed = feed.find((i) => i.kind === "listed" && i.listId === listId);
    expect(listed).toMatchObject({ listName: "Harbor nights", listCount: 1 });
    expect(listed?.actor.username).toBe("alice");
    expect(await getFeed(alice)).not.toContainEqual(expect.objectContaining({ listId }));
  });

  it("loads one review by its log id, and nothing for a hidden or review-less log", async () => {
    for (const l of await getMyLogsForTitle(alice, titleId)) await deleteLog(alice, l.id);
    const input = {
      titleId,
      kind: "show" as const,
      watchedOn: "2026-11-02",
      rating: 4.5,
      review: "Moody and lovely.",
      containsSpoilers: true,
      isRewatch: false,
      liked: false,
    };
    const { id } = await saveLog(alice, input);
    try {
      await unfollowUser(bob, "alice");
      await likeReview(bob, id);
      expect(await getReview(bob, id)).toMatchObject({
        logId: id,
        author: { id: aliceId, username: "alice" },
        title: { tmdb_id: 900000002, name: "Harbor Lights" },
        season: null,
        rating: 4.5,
        review: "Moody and lovely.",
        containsSpoilers: true,
        watchedOn: "2026-11-02",
        likeCount: 1,
        likedByMe: true,
      });
      expect(await getReview(alice, id)).toMatchObject({ likeCount: 1, likedByMe: false });
      await unlikeReview(bob, id);

      await setAccountPrivate(alice, true);
      expect(await getReview(bob, id)).toBeNull();
      await setAccountPrivate(alice, false);

      await saveLog(alice, { ...input, review: null }, id);
      expect(await getReview(alice, id)).toBeNull();
    } finally {
      await setAccountPrivate(alice, false);
      await deleteLog(alice, id);
    }
    expect(await getReview(alice, id)).toBeNull();
  });

  it("finds people and lists by search", async () => {
    const results = await searchPeopleAndLists(bob, "alice");
    expect(results).toContainEqual(expect.objectContaining({ kind: "person", username: "alice" }));
    const lists = await searchPeopleAndLists(bob, "harbor nights");
    expect(lists).toContainEqual(
      expect.objectContaining({ kind: "list", listId, ownerUsername: "alice" }),
    );
  });

  it("pages the watchlist by cursor", async () => {
    await addToWatchlist(bob, titleId);
    const all = await getWatchlist(bob, bobId);
    expect(all.length).toBeGreaterThanOrEqual(1);
    const last = all[all.length - 1]!;
    const next = await getWatchlist(bob, bobId, {
      before: { addedAt: last.addedAt, titleId: last.id },
    });
    expect(next.map((c) => c.id)).not.toContain(last.id);
    await removeFromWatchlist(bob, titleId);
  });

  it("holds a follow request for a private account until it is answered", async () => {
    await unfollowUser(bob, "alice");
    await setAccountPrivate(alice, true);
    expect(await followUser(bob, "alice")).toBe("pending");
    expect(await getFollowState(bob, aliceId)).toBe("pending");
    expect((await listFollowRequests(alice)).map((u) => u.username)).toContain(bobName);
    await answerFollowRequest(alice, bobName, true);
    expect(await getFollowState(bob, aliceId)).toBe("accepted");
    expect(await listFollowRequests(alice)).toEqual([]);
    await expect(answerFollowRequest(alice, bobName, true)).rejects.toMatchObject({
      name: "FollowError",
      reason: "request_not_found",
    });
    await setAccountPrivate(alice, false);
  });

  it("lists pending invites to the owner and to the invitee only", async () => {
    await followUser(bob, "alice");
    await followUser(alice, bobName);
    const shared = await createList(alice, {
      name: "Shared picks",
      description: null,
      ranked: false,
      collaborative: true,
    });
    try {
      expect(await getListInvites(alice, shared)).toEqual([]);
      await inviteCollaborator(alice, shared, bobName);
      expect((await getListInvites(alice, shared)).map((u) => u.id)).toEqual([bobId]);
      expect((await getListInvites(bob, shared)).map((u) => u.id)).toEqual([bobId]);
      await answerListInvite(bob, shared, true);
      expect(await getListInvites(alice, shared)).toEqual([]);
      expect((await getList(alice, shared))?.collaborators.map((u) => u.id)).toEqual([bobId]);
    } finally {
      await deleteList(alice, shared).catch(() => undefined);
      await unfollowUser(alice, bobName).catch(() => undefined);
    }
  });

  it("gives bob the lists he's on or invited to, and nobody else", async () => {
    await followUser(bob, "alice");
    await followUser(alice, bobName);
    const input = { description: null, ranked: false, collaborative: true };
    const first = await createList(alice, { ...input, name: "Accepted" });
    const second = await createList(alice, { ...input, name: "Pending" });
    const shared = async () => (await getSharedLists(bob)).map((l) => [l.name, l.invited]);
    try {
      await addToList(alice, first, titleId, null);
      await inviteCollaborator(alice, second, bobName);
      await inviteCollaborator(alice, first, bobName);
      await answerListInvite(bob, first, true);
      expect(await shared()).toEqual([
        ["Pending", true],
        ["Accepted", false],
      ]);
      const accepted = (await getSharedLists(bob))[1]!;
      expect(accepted).toMatchObject({ id: first, count: 1, owner: { username: "alice" } });
      expect(accepted.posters).toHaveLength(1);
      expect(await getSharedLists(alice)).toEqual([]);
      expect((await getUserLists(alice, bobId)).map((l) => l.id)).not.toContain(first);

      // Closed to friends for now: there's nothing to accept or add to.
      await updateList(alice, second, { ...input, name: "Pending", collaborative: false });
      expect(await shared()).toEqual([["Accepted", false]]);
      await leaveList(bob, first);
      expect(await shared()).toEqual([]);
    } finally {
      await deleteList(alice, first);
      await deleteList(alice, second);
      await unfollowUser(alice, bobName);
    }
  });

  it("hides a private collaborator and what they added from strangers", async () => {
    const anon = createScreenbuffClient({
      SUPABASE_URL: url!,
      SUPABASE_ANON_KEY: anonKey!,
      AUTH_APPLE_ENABLED: false,
      AUTH_GOOGLE_ENABLED: false,
      SITE_URL: "https://screenbuff.vercel.app",
      SITE_INDEXING: false,
    });
    const sharedId = await createList(alice, {
      name: "Shared shelf",
      description: null,
      ranked: false,
      collaborative: true,
    });
    try {
      await followUser(bob, "alice");
      await followUser(alice, bobName);
      await inviteCollaborator(alice, sharedId, bobName);
      await answerListInvite(bob, sharedId, true);
      await addToList(bob, sharedId, titleId, null);
      await setAccountPrivate(bob, true);

      const seenByAnyone = await getList(anon, sharedId);
      expect(seenByAnyone?.collaborators).toEqual([]);
      expect(seenByAnyone?.entries).toMatchObject([{ addedBy: null }]);

      for (const client of [alice, bob]) {
        const seen = await getList(client, sharedId);
        expect(seen?.collaborators.map((c) => c.username)).toEqual([bobName]);
        expect(seen?.entries).toMatchObject([{ addedBy: bobName }]);
        expect(seen?.canEdit).toBe(true);
      }

      await leaveList(bob, sharedId);
      expect((await getList(bob, sharedId))?.canEdit).toBe(false);
      await inviteCollaborator(alice, sharedId, bobName);
      await answerListInvite(bob, sharedId, true);
      await removeCollaborator(alice, sharedId, bobName);
      expect((await getList(bob, sharedId))?.canEdit).toBe(false);
      expect((await getList(alice, sharedId))?.collaborators).toEqual([]);
    } finally {
      await setAccountPrivate(bob, false);
      await deleteList(alice, sharedId);
      await unfollowUser(alice, bobName);
    }
  });
});

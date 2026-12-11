import type { ScreenbuffClient } from "./client";
import { currentUserId, USER_ROW_COLUMNS, type UserRow } from "./current-user";
import { SafetyError, safetyErrorCopy, safetyErrorFrom } from "./safety";

export type { UserRow };
export type FollowState = "self" | "none" | "pending" | "accepted";
export type FollowCounts = { followers: number; following: number };

export type FollowReason = "user_not_found" | "cannot_follow_self" | "request_not_found";

export class FollowError extends Error {
  readonly reason: FollowReason;
  constructor(reason: FollowReason) {
    super(`follow_${reason}`);
    this.name = "FollowError";
    this.reason = reason;
  }
}

export const FOLLOW_PAGE_SIZE = 50;

function fail(error: { message: string }): never {
  const limited = safetyErrorFrom(error);
  if (limited && limited.reason === "daily_limit_reached") throw limited;
  if (error.message.includes("user_not_found")) throw new FollowError("user_not_found");
  if (error.message.includes("cannot_follow_self")) throw new FollowError("cannot_follow_self");
  if (error.message.includes("request_not_found")) throw new FollowError("request_not_found");
  throw error;
}

/** Follows someone. A public account accepts at once; a private one gets a pending request. */
export async function followUser(
  client: ScreenbuffClient,
  username: string,
): Promise<"accepted" | "pending"> {
  const { data, error } = await client.rpc("follow_user", { p_username: username });
  if (error) fail(error);
  return data === "pending" ? "pending" : "accepted";
}

/** Unfollows, or cancels a pending request. */
export async function unfollowUser(client: ScreenbuffClient, username: string): Promise<void> {
  const { error } = await client.rpc("unfollow_user", { p_username: username });
  if (error) fail(error);
}

/** Approves (accept = true) or declines a pending request from `username`. */
export async function answerFollowRequest(
  client: ScreenbuffClient,
  username: string,
  accept: boolean,
): Promise<void> {
  const { error } = await client.rpc("answer_follow_request", {
    p_username: username,
    p_accept: accept,
  });
  if (error) fail(error);
}

/** Stops `username` following you. */
export async function removeFollower(client: ScreenbuffClient, username: string): Promise<void> {
  const { error } = await client.rpc("remove_follower", { p_username: username });
  if (error) fail(error);
}

/** How the signed-in person relates to `userId`. */
export async function getFollowState(
  client: ScreenbuffClient,
  userId: string,
): Promise<FollowState> {
  const me = await currentUserId(client);
  if (me === userId) return "self";
  const { data, error } = await client
    .from("follows")
    .select("status")
    .eq("follower_id", me)
    .eq("followee_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return "none";
  return data.status === "pending" ? "pending" : "accepted";
}

/** Whether a viewer may see someone's activity: the same rule as can_see_user() in the database,
 * which (through RLS) is the real guard. */
export function canSeeProfile(followState: FollowState, isPrivate: boolean): boolean {
  return followState === "self" || followState === "accepted" || !isPrivate;
}

/** What to say when following or unfollowing fails. */
export function followErrorCopy(error: unknown): string {
  if (error instanceof SafetyError) {
    return safetyErrorCopy(error, { fallback: "We couldn't update that just now. Try again." });
  }
  if (error instanceof FollowError && error.reason === "user_not_found") {
    return "This account no longer exists.";
  }
  return "We couldn't update that just now. Try again.";
}

/** What went wrong answering a follow request, and whether there is still a request to answer. */
export function followRequestProblem(
  error: unknown,
  username: string,
): { gone: boolean; copy: string } {
  if (error instanceof FollowError && error.reason === "request_not_found") {
    // Taken back, or answered on another device.
    return { gone: true, copy: "That request is no longer pending." };
  }
  return { gone: false, copy: `We couldn't answer @${username} just now. Try again.` };
}

/** Followers and following. Zeros when the person is private and you don't follow them. */
export async function getFollowCounts(
  client: ScreenbuffClient,
  userId: string,
): Promise<FollowCounts> {
  const { data, error } = await client.rpc("follow_counts", { p_user: userId });
  if (error) throw error;
  const row = data[0];
  return { followers: row?.followers ?? 0, following: row?.following ?? 0 };
}

type FollowJoin = { follower?: UserRow | null; followee?: UserRow | null };

async function listPeople(
  client: ScreenbuffClient,
  side: "follower" | "followee",
  filters: { followee_id?: string; follower_id?: string },
  status: "accepted" | "pending",
  page: number,
): Promise<UserRow[]> {
  const column = side === "follower" ? "follower_id" : "followee_id";
  let query = client
    .from("follows")
    .select(`created_at, ${side}:profiles!${column}!inner(${USER_ROW_COLUMNS})`)
    .eq("status", status);
  if (filters.followee_id) query = query.eq("followee_id", filters.followee_id);
  if (filters.follower_id) query = query.eq("follower_id", filters.follower_id);
  const from = page * FOLLOW_PAGE_SIZE;
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order(column, { ascending: false })
    .range(from, from + FOLLOW_PAGE_SIZE - 1);
  if (error) throw error;
  return (data as unknown as FollowJoin[])
    .map((row) => row[side])
    .filter((u): u is UserRow => !!u && !!u.username);
}

/** People who follow `userId` (accepted), newest first. `page` starts at 0. */
export function listFollowers(
  client: ScreenbuffClient,
  userId: string,
  page = 0,
): Promise<UserRow[]> {
  return listPeople(client, "follower", { followee_id: userId }, "accepted", page);
}

/** People `userId` follows (accepted), newest first. `page` starts at 0. */
export function listFollowing(
  client: ScreenbuffClient,
  userId: string,
  page = 0,
): Promise<UserRow[]> {
  return listPeople(client, "followee", { follower_id: userId }, "accepted", page);
}

/** People waiting for the signed-in person to approve their follow, newest first. */
export async function listFollowRequests(client: ScreenbuffClient): Promise<UserRow[]> {
  const me = await currentUserId(client);
  return listPeople(client, "follower", { followee_id: me }, "pending", 0);
}

/** Switches the signed-in person's account between private and public. */
export async function setAccountPrivate(
  client: ScreenbuffClient,
  isPrivate: boolean,
): Promise<void> {
  const me = await currentUserId(client);
  const { error } = await client.from("profiles").update({ is_private: isPrivate }).eq("id", me);
  if (error) throw error;
}

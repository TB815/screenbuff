import { heldMark, type HeldRow, type HeldText, kickChecks, readWithHeld } from "./checks";
import type { ScreenbuffClient } from "./client";
import type { Database } from "./database.types";
import {
  AUTHOR_COLUMNS,
  currentUserIdOrNull,
  isForbidden,
  isIsoTimestamp,
  isMissingColumn,
  USER_ROW_COLUMNS,
  type UserRow,
} from "./current-user";
import { SafetyError, safetyErrorCopy, safetyErrorFrom, type SafetyReason } from "./safety";

type PostCommentArgs = Omit<Database["public"]["Functions"]["post_comment"]["Args"], "p_body">;

export const COMMENT_MAX = 1000;
export const MENTION_MAX = 10;
export const COMMENTS_PAGE_SIZE = 50;

export type CommentReason = "too_long" | "empty" | "not_a_review" | "forbidden";

export class CommentError extends Error {
  readonly reason: CommentReason;
  constructor(reason: CommentReason) {
    super(`comment_${reason}`);
    this.name = "CommentError";
    this.reason = reason;
  }
}

/** A comment goes on a review (a log) or a list: exactly one. */
export type CommentTarget = { logId: number } | { listId: number };

export type CommentCheck =
  { ok: true; value: string } | { ok: false; reason: "empty" | "too_long" };

// Same rule as the comments table: 1 to 1,000 characters once trimmed (counted by code point).
export function validateComment(body: string): CommentCheck {
  const value = body.trim();
  if (value.length === 0) return { ok: false, reason: "empty" };
  if (Array.from(value).length > COMMENT_MAX) return { ok: false, reason: "too_long" };
  return { ok: true, value };
}

// The very pattern the database uses to decide who was mentioned (comments_notify): a name of
// 3 to 20 letters, digits or underscores, after the start or a non-name character, and not
// followed by more name characters (so a 21-character name mentions nobody).
const MENTION = /(^|[^a-z0-9_])@([a-z0-9_]{3,20})(?![a-z0-9_])/gi;

/** The first 10 distinct usernames @mentioned in a comment, lowercase, in order of appearance. */
export function mentionsIn(body: string): string[] {
  const names = new Set<string>();
  for (const match of body.matchAll(MENTION)) {
    names.add(match[2]!.toLowerCase());
    if (names.size === MENTION_MAX) break;
  }
  return [...names];
}

// The database takes exactly one id and wants the other sent as null. (The generated types
// don't mark it nullable, hence the cast.)
function targetArgs(target: CommentTarget): PostCommentArgs {
  return ("logId" in target
    ? { p_log_id: target.logId, p_list_id: null }
    : { p_log_id: null, p_list_id: target.listId }) as unknown as PostCommentArgs;
}

/** What to say when posting a comment fails. */
export function commentErrorCopy(
  error: unknown,
  target: CommentTarget,
  /** Whose review or list it is, for the "who can comment" message. */
  ownerName?: string,
): string {
  if (error instanceof SafetyError) return safetyErrorCopy(error, { ownerName });
  if (error instanceof CommentError) {
    if (error.reason === "too_long") return "Keep comments to 1,000 characters.";
    if (error.reason === "empty") return "Write something first.";
    if (error.reason === "forbidden") {
      return `You can't comment on this ${"logId" in target ? "review" : "list"}.`;
    }
    if (error.reason === "not_a_review") return "This review isn't here anymore.";
  }
  return "We couldn't post your comment. Try again.";
}

// The safety reasons posting a comment can run into (the rest belong to other actions).
const POST_LIMITS: readonly SafetyReason[] = [
  "comments_limited",
  "account_limited",
  "daily_limit_reached",
  "links_not_allowed_yet",
];

/** Posts a comment and returns its id. Mentioned people are notified by the database. */
export async function postComment(
  client: ScreenbuffClient,
  target: CommentTarget,
  body: string,
): Promise<number> {
  const { data, error } = await client.rpc("post_comment", {
    ...targetArgs(target),
    p_body: body,
  });
  if (error) {
    const limited = safetyErrorFrom(error);
    if (limited && POST_LIMITS.includes(limited.reason)) throw limited;
    if (isForbidden(error)) throw new CommentError("forbidden");
    if (error.message.includes("not_a_review")) throw new CommentError("not_a_review");
    if (error.message.includes("comments_body_length")) {
      const check = validateComment(body);
      throw new CommentError(!check.ok && check.reason === "too_long" ? "too_long" : "empty");
    }
    throw error;
  }
  kickChecks(client);
  return data;
}

/** The comment's author, or the owner of the review or list it's on, may delete it. */
export async function deleteComment(client: ScreenbuffClient, commentId: number): Promise<void> {
  const { error } = await client.rpc("delete_comment", { p_comment_id: commentId });
  if (error) {
    if (isForbidden(error)) throw new CommentError("forbidden");
    throw error;
  }
}

export type CommentRow = {
  id: number;
  body: string;
  createdAt: string;
  author: UserRow;
  canDelete: boolean;
  /** True for the owner of the review or list: they may hide it (or unhide it). */
  canHide: boolean;
  /** The owner hid this comment (only they see that; its author sees nothing different). */
  hidden: boolean;
  /** Screenbuff removed it. Only its author still sees it, as a notice. */
  removed: boolean;
  /** Set on your own comment while it waits to be checked and others can't see it. */
  held: HeldText | null;
};

/** Where the next page of comments starts: the last comment of the page before. */
export type CommentCursor = { at: string; id: number };

/** Comments on a review or list, newest first. Pass the last one of a page as `before` for more. */
export async function getComments(
  client: ScreenbuffClient,
  target: CommentTarget,
  options: { before?: CommentCursor; limit?: number } = {},
): Promise<CommentRow[]> {
  const me = await currentUserIdOrNull(client);
  const buildQuery = (authorColumns: string, held: boolean) => {
    let query = client
      .from("comments")
      .select(
        `id, body, created_at, hidden_at, removed_at, author:profiles!author_id(${authorColumns})${
          held ? ", held_at, held:content_checks(kind, held_body, status, needs_support)" : ""
        }`,
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(options.limit ?? COMMENTS_PAGE_SIZE);
    query =
      "logId" in target ? query.eq("log_id", target.logId) : query.eq("list_id", target.listId);
    if (options.before) {
      const { at, id } = options.before;
      if (!isIsoTimestamp(at) || !Number.isInteger(id)) throw new Error("invalid_comment_cursor");
      query = query.or(`created_at.lt."${at}",and(created_at.eq."${at}",id.lt.${id})`);
    }
    return query;
  };

  // The owner of the review or list may delete any comment on it, so find the owner too.
  const ownerQuery =
    "logId" in target
      ? client.from("logs").select("owner:user_id").eq("id", target.logId).maybeSingle()
      : client.from("lists").select("owner:owner_id").eq("id", target.listId).maybeSingle();
  const read = (columns: string) => readWithHeld(me !== null, (held) => buildQuery(columns, held));
  const [firstTry, owner] = await Promise.all([read(AUTHOR_COLUMNS), ownerQuery]);
  let comments = firstTry;
  // Remove after piece 9 is live: for the few minutes between Vercel deploying this code and the
  // database update (deploy-db) landing, profiles has no supporter column yet. Read without it.
  if (comments.error && isMissingColumn(comments.error)) {
    comments = await read(USER_ROW_COLUMNS);
  }
  if (comments.error) throw comments.error;
  if (owner.error) throw owner.error;
  const ownerId = (owner.data as unknown as { owner: string } | null)?.owner ?? null;

  return (
    comments.data as unknown as {
      id: number;
      body: string;
      created_at: string;
      hidden_at: string | null;
      removed_at: string | null;
      held_at?: string | null;
      held?: HeldRow[];
      author: UserRow;
    }[]
  ).map((c) => {
    const held = heldMark("comment", c.held, !!c.held_at);
    // One that the check took down reads like one that staff took down.
    const removedByCheck = held?.state === "removed";
    return {
      id: c.id,
      body: c.body,
      createdAt: c.created_at,
      author: c.author,
      canDelete: me !== null && (c.author.id === me || ownerId === me),
      canHide: me !== null && ownerId === me,
      hidden: (c.hidden_at ?? null) !== null && me !== null && ownerId === me,
      removed: (c.removed_at ?? null) !== null || removedByCheck,
      held: removedByCheck ? null : held,
    };
  });
}

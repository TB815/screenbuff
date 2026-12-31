import type { ScreenbuffClient } from "./client";
import { currentUserId, isForbidden } from "./current-user";

export type SafetyReason =
  | "comments_limited"
  | "agreement_required"
  | "account_limited"
  | "account_suspended"
  | "review_removed"
  | "daily_limit_reached"
  | "links_not_allowed_yet"
  | "report_limit_reached"
  | "too_many_muted_words"
  | "cannot_report_own"
  | "cannot_report"
  | "cannot_block_self"
  | "cannot_mute_self"
  | "user_not_found"
  | "forbidden";

export class SafetyError extends Error {
  readonly reason: SafetyReason;
  constructor(reason: SafetyReason) {
    super(`safety_${reason}`);
    this.name = "SafetyError";
    this.reason = reason;
  }
}

// Postgres message text -> reason.
const MESSAGE_REASONS: readonly SafetyReason[] = [
  "comments_limited",
  "agreement_required",
  "account_limited",
  "account_suspended",
  "review_removed",
  "daily_limit_reached",
  "links_not_allowed_yet",
  "report_limit_reached",
  "too_many_muted_words",
  "cannot_report_own",
  // After cannot_report_own, which contains it.
  "cannot_report",
  "cannot_block_self",
  "cannot_mute_self",
  "user_not_found",
];

/** The SafetyError for a database error about limits, blocks or reports; null for anything else. */
export function safetyErrorFrom(error: { code?: string; message: string }): SafetyError | null {
  for (const reason of MESSAGE_REASONS) {
    if (error.message.includes(reason)) return new SafetyError(reason);
  }
  return null;
}

/** Throws a SafetyError when the database error is one of ours, otherwise the error itself. */
export function failSafety(error: { code?: string; message: string }): never {
  const known = safetyErrorFrom(error);
  if (known) throw known;
  if (isForbidden(error)) throw new SafetyError("forbidden");
  throw error;
}

export const SAFETY_ERROR_COPY: Partial<Record<SafetyReason, string>> = {
  agreement_required: "Our terms have changed. Reload Screenbuff to read and agree to them first.",
  account_limited: "Your account is limited right now, so you can't post this.",
  account_suspended: "Your account is suspended, so you can't do this right now.",
  review_removed:
    "A moderator removed this review, so it can't be written again. You can still change your rating.",
  daily_limit_reached: "That's the limit for today. Try again tomorrow.",
  links_not_allowed_yet: "Links unlock after you've been here a few days.",
  report_limit_reached: "You've sent a lot of reports today. We'll get to them.",
  too_many_muted_words: "You can mute up to 100 words.",
};

/**
 * What to tell people when a limit stops them. `ownerName` is whose review or list it is (for the
 * "who can comment" rule). Returns `fallback` for any error that isn't one of ours.
 */
export function safetyErrorCopy(
  error: unknown,
  options: { ownerName?: string; fallback?: string } = {},
): string {
  const fallback = options.fallback ?? "Something went wrong. Try again.";
  if (!(error instanceof SafetyError)) return fallback;
  if (error.reason === "comments_limited") {
    return options.ownerName
      ? `Only people ${options.ownerName} follows can comment.`
      : "Only people they follow can comment.";
  }
  return SAFETY_ERROR_COPY[error.reason] ?? fallback;
}

/** Supabase refuses sign-in for a suspended or banned account (the database sets banned_until). */
export function isBannedAuthError(error: { code?: string; message: string }): boolean {
  return error.code === "user_banned" || /banned/i.test(error.message);
}

/**
 * Supabase's CAPTCHA setting refused the request: the bot check's token was missing, used or refused,
 * or Supabase couldn't reach Cloudflare to ask. Anything else (rate limits, bans) isn't this.
 */
export function isCaptchaError(error: { code?: string; message: string }): boolean {
  return error.code === "captcha_failed" || /captcha/i.test(error.message);
}

/** What to say when sending a report fails. */
export function reportErrorCopy(error: unknown): string {
  if (error instanceof SafetyError) {
    if (error.reason === "cannot_report_own") return "You can't report your own things.";
    if (error.reason === "cannot_report") return "This can't be reported.";
    if (error.reason === "forbidden") return "This isn't available to report anymore.";
    if (error.reason === "report_limit_reached") return SAFETY_ERROR_COPY.report_limit_reached!;
    if (error.reason === "account_suspended") return SAFETY_ERROR_COPY.account_suspended!;
  }
  return "We couldn't send your report. Try again.";
}

// ---------------------------------------------------------------- reporting

export type ReportReason =
  "spoiler" | "harassment" | "spam" | "sexual" | "self_harm" | "illegal" | "other";

export type ReportTarget =
  | { kind: "review" | "comment" | "list" | "idea"; id: number }
  | { kind: "profile"; username: string };

export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: "spoiler", label: "Spoilers without a warning" },
  { id: "harassment", label: "Harassment or hate" },
  { id: "spam", label: "Spam or self-promotion" },
  { id: "sexual", label: "Sexual or graphic content" },
  { id: "self_harm", label: "Someone may be at risk" },
  { id: "illegal", label: "Something illegal" },
  { id: "other", label: "Something else" },
];

export const REPORT_NOTE_MAX = 500;

/** Shown after "Someone may be at risk" is picked. */
export const CRISIS_LINE_COPY =
  "If someone is in danger right now, call or text 988 (Suicide & Crisis Lifeline) or call 911.";

/** Reports a review, comment, list, idea or profile. Reporting the same thing twice does nothing. */
export async function reportContent(
  client: ScreenbuffClient,
  target: ReportTarget,
  reason: ReportReason,
  note: string | null,
): Promise<void> {
  const { error } = await client.rpc("report_content", {
    p_kind: target.kind,
    p_id: target.kind === "profile" ? target.username : String(target.id),
    p_reason: reason,
    p_note: (note?.trim() || null) as string,
  });
  if (error) failSafety(error);
}

// ---------------------------------------------------------------- blocks and mutes

/** A person in your blocked or muted list. */
export type BlockedPerson = {
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: string;
};

type PersonRpcRow = {
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
};

function toPerson(row: PersonRpcRow): BlockedPerson {
  return {
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
}

export async function blockUser(client: ScreenbuffClient, username: string): Promise<void> {
  const { error } = await client.rpc("block_user", { p_username: username });
  if (error) failSafety(error);
}

export async function unblockUser(client: ScreenbuffClient, username: string): Promise<void> {
  const { error } = await client.rpc("unblock_user", { p_username: username });
  if (error) failSafety(error);
}

export async function muteUser(client: ScreenbuffClient, username: string): Promise<void> {
  const { error } = await client.rpc("mute_user", { p_username: username });
  if (error) failSafety(error);
}

export async function unmuteUser(client: ScreenbuffClient, username: string): Promise<void> {
  const { error } = await client.rpc("unmute_user", { p_username: username });
  if (error) failSafety(error);
}

/** People you've blocked, newest first. */
export async function listBlocked(client: ScreenbuffClient): Promise<BlockedPerson[]> {
  const { data, error } = await client.rpc("my_blocks");
  if (error) throw error;
  return (data as PersonRpcRow[]).map(toPerson);
}

/** People you've muted, newest first. */
export async function listMuted(client: ScreenbuffClient): Promise<BlockedPerson[]> {
  const { data, error } = await client.rpc("my_mutes");
  if (error) throw error;
  return (data as PersonRpcRow[]).map(toPerson);
}

// ---------------------------------------------------------------- muted words

export const MUTED_WORD_MAX = 50;
export const MUTED_WORDS_LIMIT = 100;

/** Your muted words and phrases, oldest first. */
export async function getMutedWords(client: ScreenbuffClient): Promise<string[]> {
  const me = await currentUserId(client);
  const { data, error } = await client
    .from("muted_words")
    .select("phrase")
    .eq("user_id", me)
    .order("created_at", { ascending: true })
    .order("phrase", { ascending: true });
  if (error) throw error;
  return data.map((row) => row.phrase);
}

export async function addMutedWord(client: ScreenbuffClient, phrase: string): Promise<void> {
  const { error } = await client.rpc("add_muted_word", { p_phrase: phrase });
  if (error) failSafety(error);
}

export async function removeMutedWord(client: ScreenbuffClient, phrase: string): Promise<void> {
  const { error } = await client.rpc("remove_muted_word", { p_phrase: phrase });
  if (error) failSafety(error);
}

// ---------------------------------------------------------------- who can comment, hiding

export type CommentPermission = "everyone" | "following";

export async function getCommentPermission(client: ScreenbuffClient): Promise<CommentPermission> {
  const me = await currentUserId(client);
  const { data, error } = await client
    .from("profiles")
    .select("comment_permission")
    .eq("id", me)
    .single();
  if (error) throw error;
  return data.comment_permission === "following" ? "following" : "everyone";
}

export async function setCommentPermission(
  client: ScreenbuffClient,
  permission: CommentPermission,
): Promise<void> {
  const me = await currentUserId(client);
  const { error } = await client
    .from("profiles")
    .update({ comment_permission: permission })
    .eq("id", me);
  if (error) throw error;
}

/** Hides (or shows again) a comment on your own review or list. */
export async function hideComment(
  client: ScreenbuffClient,
  commentId: number,
  hidden: boolean,
): Promise<void> {
  const { error } = await client.rpc("hide_comment", {
    p_comment_id: commentId,
    p_hidden: hidden,
  });
  if (error) failSafety(error);
}

// ---------------------------------------------------------------- notices and standing

export type AccountNotice = { id: number; message: string; createdAt: string; seen: boolean };

/** Notices from the last 30 days, unseen first. */
export async function getNotices(client: ScreenbuffClient): Promise<AccountNotice[]> {
  const { data, error } = await client.rpc("my_notices");
  if (error) throw error;
  return data.map((n) => ({
    id: n.id,
    message: n.message,
    createdAt: n.created_at,
    seen: n.seen_at !== null,
  }));
}

export async function markNoticesSeen(client: ScreenbuffClient): Promise<void> {
  const { error } = await client.rpc("mark_notices_seen");
  if (error) throw error;
}

export type MyStanding = {
  /** "ok", "limited" or "suspended" (a ban is a suspension with no end date). */
  standing: string;
  limitedUntil: string | null;
  suspendedUntil: string | null;
};

/** Your own standing (never anyone else's). */
export async function getMyStanding(client: ScreenbuffClient): Promise<MyStanding> {
  const { data, error } = await client.rpc("my_standing");
  if (error) throw error;
  const row = data[0];
  return {
    standing: row?.standing ?? "ok",
    limitedUntil: row?.limited_until ?? null,
    suspendedUntil: row?.suspended_until ?? null,
  };
}

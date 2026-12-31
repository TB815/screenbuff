// Staff only. Every function here is refused by the database for anyone who isn't staff.
import type { ScreenbuffClient } from "./client";
import { WAITING_STATUSES } from "./checks";
import { isMissingFunction } from "./current-user";
import { failSafety, REPORT_REASONS, type ReportReason } from "./safety";

// How serious each reason is (decision 7); the database ranks the queue with the same numbers.
export const REPORT_WEIGHTS: Record<ReportReason, number> = {
  illegal: 100,
  self_harm: 90,
  sexual: 60,
  harassment: 60,
  spam: 30,
  spoiler: 20,
  other: 10,
};

/** The most serious of these reasons (the one named in the notice to the author). */
export function mostSeriousReason(reasons: ReportReason[]): ReportReason {
  return reasons.reduce<ReportReason>(
    (best, r) => (REPORT_WEIGHTS[r] > REPORT_WEIGHTS[best] ? r : best),
    reasons[0] ?? "other",
  );
}

export type Strike = "warn" | "limit" | "suspend" | "ban";
export type CaseKind =
  | "review"
  | "comment"
  | "list"
  | "profile"
  | "idea"
  // Only automatic checks have these: a report is about the list, log or profile they're on.
  | "list_note"
  | "top5_note"
  | "display_name"
  | "bio"
  | "username"
  // Unusual ratings on a title: about nobody in particular (see getRatingsCase).
  | "ratings";

export type QueueCase = {
  /** `review:123`, `comment:45`, `list:9`, `idea:4`, `profile:<user id>`, `check:7` or `ratings:3`. */
  key: string;
  /** Nobody reported it: the automatic checks brought it up (`check:7`, `ratings:3`). */
  automatic: boolean;
  kind: CaseKind;
  /** Null for unusual ratings, which are about a title. */
  authorId: string | null;
  authorUsername: string | null;
  score: number;
  reportCount: number;
  topReason: ReportReason | "unusual_ratings";
  /** Claude's note about a reported case, if it read it. See claudeNoteLine. */
  claudeNote: string | null;
  preview: string | null;
  oldestAt: string;
};

/** An automatic check, and exactly which version of the words it is about. */
export type CaseCheck = { id: number; version: number; status: string; reason: string | null };

export type ModCase = {
  target: { caseKey: string; kind: CaseKind; id: string };
  /** The content as it is now (null once deleted). */
  currentContent: Record<string, unknown> | null;
  /** The content as it was when first reported. */
  snapshot: Record<string, unknown>;
  reports: {
    reason: ReportReason;
    note: string | null;
    reporterUsername: string | null;
    createdAt: string;
  }[];
  author: {
    username: string | null;
    joinedAt: string;
    strikes12Months: number;
    standing: string;
    otherOpenCases: number;
  };
  /** The next step on the strike ladder. */
  suggestedAction: Strike;
  /** For `check:` cases, the check itself. For a reported post, its check if it has one. */
  check: CaseCheck | null;
  /** Claude's note about it, if it read it. See claudeNoteLine. */
  claudeNote: string | null;
  /** Whether a check keeps it from everyone but its author. The words above are shown to staff anyway. */
  hidden: boolean;
  /** A reported case whose check says that the writer may be at risk. Removing it sends the kind notice. */
  atRisk: boolean;
  /** On a profile (or a check of its name or bio): the parts that are hidden. */
  hiddenParts: ProfilePart[];
  /** And the parts whose check is still open while everyone can see them. */
  openParts: ProfilePart[];
};
export type ProfilePart = "display_name" | "bio";

export type RecentAction = {
  id: number;
  /** The automatic check did it, not a person. */
  automatic: boolean;
  /** The words it was about, for staff to judge the check by. */
  preview: string | null;
  /** The `check:` case to open, where a strike can be added. */
  checkId: number | null;
  action: string;
  username: string | null;
  targetKind: string | null;
  reason: string | null;
  createdAt: string;
  undoneAt: string | null;
};

/** Whether the signed-in person is staff (the app shows the Moderation row only then). */
export async function isStaff(client: ScreenbuffClient): Promise<boolean> {
  const { data, error } = await client.rpc("is_staff");
  if (error) throw error;
  return data === true;
}

export async function getQueue(client: ScreenbuffClient): Promise<QueueCase[]> {
  const { data, error } = await client.rpc("mod_queue");
  if (error) failSafety(error);
  return data.map((r) => ({
    key: r.case_key,
    automatic: r.case_key.startsWith("check:") || isRatingsCase(r.case_key),
    kind: r.target_kind as CaseKind,
    authorId: r.target_user_id,
    authorUsername: r.username,
    score: r.score,
    reportCount: r.report_count,
    topReason: r.top_reason as QueueCase["topReason"],
    // Missing until the database update that adds the checks.
    claudeNote: r.claude_note ?? null,
    preview: r.preview,
    oldestAt: r.oldest_at,
  }));
}

type CaseJson = {
  target: { case_key: string; kind: CaseKind; id: string };
  current_content: Record<string, unknown> | null;
  snapshot: Record<string, unknown>;
  reports: {
    reason: ReportReason;
    note: string | null;
    reporter_username: string | null;
    created_at: string;
  }[];
  author: {
    username: string | null;
    joined_at: string;
    strikes_12mo: number;
    standing: string;
    open_cases: number;
  };
  suggested_action: Strike;
  // Missing until the database update that adds the checks.
  check?: CaseCheck | null;
  triage?: { note: string; severity: number } | null;
  hidden?: boolean;
  at_risk?: boolean;
  hidden_parts?: ProfilePart[];
  open_parts?: ProfilePart[];
};

/** Whether getCase failed because the case is closed or gone (not because of the connection). */
export function isCaseGone(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.includes("case_not_found");
}

export async function getCase(client: ScreenbuffClient, key: string): Promise<ModCase> {
  const { data, error } = await client.rpc("mod_case", { p_case_key: key });
  if (error) failSafety(error);
  const c = data as unknown as CaseJson;
  return {
    target: { caseKey: c.target.case_key, kind: c.target.kind, id: c.target.id },
    currentContent: c.current_content,
    snapshot: c.snapshot,
    reports: c.reports.map((r) => ({
      reason: r.reason,
      note: r.note,
      reporterUsername: r.reporter_username,
      createdAt: r.created_at,
    })),
    author: {
      username: c.author.username,
      joinedAt: c.author.joined_at,
      strikes12Months: c.author.strikes_12mo,
      standing: c.author.standing,
      otherOpenCases: c.author.open_cases,
    },
    suggestedAction: c.suggested_action,
    check: c.check ?? null,
    claudeNote: c.triage?.note ?? null,
    hidden: c.hidden ?? false,
    atRisk: c.at_risk ?? false,
    hiddenParts: c.hidden_parts ?? [],
    openParts: c.open_parts ?? [],
  };
}

/**
 * The database refused a decision: the words changed, someone else decided, or they already have a
 * strike. Nothing was done; caseAfterRefusal tells which.
 */
export class CheckChangedError extends Error {
  constructor() {
    super("check_changed");
    this.name = "CheckChangedError";
  }
}

/**
 * Staff's answer to an automatic check: let the words through, or remove them (with a strike or
 * not). It only counts for the exact words staff read; a CheckChangedError says they changed. For
 * words the check already removed, only adding a strike works, once.
 */
export async function decideCheck(
  client: ScreenbuffClient,
  check: CaseCheck,
  decision: { approve: true } | { approve: false; strike: Strike | null },
): Promise<void> {
  const { error } = await client.rpc("mod_check_decide", {
    p_id: check.id,
    p_approve: decision.approve,
    p_reason: check.reason ?? "other",
    p_version: check.version,
    ...(!decision.approve && decision.strike ? { p_strike: decision.strike } : {}),
  });
  if (!error) return;
  if (error.message.includes("case_not_found")) throw new CheckChangedError();
  failSafety(error);
}

/**
 * What to show after a CheckChangedError. `latest` is the case as it is now, when there is something
 * new to decide; `gone` means there is nothing left to do here, so leave the buttons out. When we
 * can't tell (no connection), neither: the same screen stays, to try again.
 */
export async function caseAfterRefusal(
  client: ScreenbuffClient,
  key: string,
  was: CaseCheck,
): Promise<{ latest: ModCase | null; gone: boolean; message: string }> {
  try {
    const latest = await getCase(client, key);
    const same = latest.check?.version === was.version && latest.check.status === was.status;
    if (!same) return { latest, gone: false, message: CHECK_CHANGED_COPY };
    // The same removed words, refused: only a strike they already have does that.
    if (was.status === "rejected") return { latest: null, gone: true, message: CHECK_STRUCK_COPY };
  } catch (error) {
    if (isCaseGone(error)) return { latest: null, gone: true, message: CHECK_GONE_COPY };
  }
  return { latest: null, gone: false, message: STAFF_FAILED };
}

// ---------------------------------------------------------------- unusual ratings

/** A title that many new accounts rated very high or very low in a short time. */
export type RatingsCase = {
  id: number;
  /** "Heat (1995)" */
  title: string;
  windowStart: string;
  windowEnd: string;
  /** People, in that time. */
  ratings: number;
  /** How many gave `lowMax` stars or less, and `highMin` or more. */
  low: number;
  high: number;
  lowMax: number;
  highMin: number;
  fromNew: number;
  usualPerDay: number;
  /** Imported ones, which is only an alert: they count until staff keep them out. */
  imported: boolean;
  /** Ratings from new accounts: left out until staff decide or, when imported, only if staff say so. */
  leftOut: number;
};

/** Whether a case is about unusual ratings: read it with getRatingsCase, not getCase. */
export function isRatingsCase(key: string): boolean {
  return key.startsWith("ratings:");
}

type RatingsJson = {
  ratings: {
    title_name: string;
    year: number | null;
    window_start: string;
    window_end: string;
    left_out: number;
    stats: {
      ratings: number;
      low: number;
      high: number;
      from_new: number;
      usual_per_day: number;
      low_max: number;
      high_min: number;
      imported?: boolean;
    };
  };
};

export async function getRatingsCase(client: ScreenbuffClient, key: string): Promise<RatingsCase> {
  const { data, error } = await client.rpc("mod_case", { p_case_key: key });
  if (error) failSafety(error);
  const { ratings: r } = data as unknown as RatingsJson;
  return {
    id: Number(key.slice("ratings:".length)),
    title: r.year === null ? r.title_name : `${r.title_name} (${r.year})`,
    windowStart: r.window_start,
    windowEnd: r.window_end,
    ratings: r.stats.ratings,
    low: r.stats.low,
    high: r.stats.high,
    lowMax: r.stats.low_max,
    highMin: r.stats.high_min,
    fromNew: r.stats.from_new,
    usualPerDay: r.stats.usual_per_day,
    imported: r.stats.imported ?? false,
    leftOut: r.left_out,
  };
}

/**
 * Staff's answer: count the ratings toward the score, or keep them out. A CheckChangedError says that
 * someone else already decided.
 */
export async function decideRatings(
  client: ScreenbuffClient,
  id: number,
  count: boolean,
): Promise<void> {
  const { error } = await client.rpc("mod_ratings_decide", { p_id: id, p_count: count });
  if (!error) return;
  if (isCaseGone(error)) throw new CheckChangedError();
  failSafety(error);
}

export type ChecksStatus = {
  /** Everything not answered yet. */
  waiting: number;
  /** New posts are waiting too long. */
  delayed: boolean;
  claudeOn: boolean;
  claudeToday: number;
  claudeDailyLimit: number;
  claudeMonth: number;
  claudeMonthlyLimit: number;
};

/** How the automatic checks are doing. Null while the database doesn't have them yet. */
export async function getChecksStatus(client: ScreenbuffClient): Promise<ChecksStatus | null> {
  const { data, error } = await client.rpc("mod_checks_status");
  if (error) {
    // Remove after piece 5 part 2 is live (the website goes live before the database update).
    if (isMissingFunction(error)) return null;
    failSafety(error);
  }
  const s = data as {
    waiting: number;
    delayed: boolean;
    claude_enabled: boolean;
    claude_today: number;
    claude_month: number;
    claude_daily_limit: number;
    claude_monthly_limit: number;
  };
  return {
    waiting: s.waiting,
    delayed: s.delayed,
    claudeOn: s.claude_enabled,
    claudeToday: s.claude_today,
    claudeDailyLimit: s.claude_daily_limit,
    claudeMonth: s.claude_month,
    claudeMonthlyLimit: s.claude_monthly_limit,
  };
}

/** Removes the thing and/or adds a strike, resolves the case and notifies the author. */
export async function act(
  client: ScreenbuffClient,
  key: string,
  opts: { remove: boolean; strike: Strike | null; reason: string },
): Promise<void> {
  const { error } = await client.rpc("mod_act", {
    p_case_key: key,
    p_remove: opts.remove,
    p_strike: opts.strike as string,
    p_reason: opts.reason,
  });
  if (error) failSafety(error);
}

export async function dismiss(client: ScreenbuffClient, key: string): Promise<void> {
  const { error } = await client.rpc("mod_dismiss", { p_case_key: key });
  if (error) failSafety(error);
}

export async function getRecent(client: ScreenbuffClient, limit = 50): Promise<RecentAction[]> {
  const { data, error } = await client.rpc("mod_recent", { p_limit: limit });
  if (error) failSafety(error);
  return data.map((r) => ({
    id: r.id,
    action: r.action,
    username: r.username,
    targetKind: r.target_kind,
    // Missing until the database update that adds the checks.
    automatic: r.automatic ?? false,
    preview: r.preview ?? null,
    checkId: r.check_id ?? null,
    reason: r.reason,
    createdAt: r.created_at,
    undoneAt: r.undone_at,
  }));
}

export async function undo(client: ScreenbuffClient, actionId: number): Promise<void> {
  const { error } = await client.rpc("mod_undo", { p_action_id: actionId });
  if (error) failSafety(error);
}

/** How many cases are open (shown beside the Moderation row). */
export async function getOpenCount(client: ScreenbuffClient): Promise<number> {
  const { data, error } = await client.rpc("mod_open_count");
  if (error) failSafety(error);
  return data;
}

// ---------------------------------------------------------------- words for the staff screens

/** Report reasons by id, for the labels staff read ("Spam or self-promotion"). */
export const REASON_LABELS: Record<string, string> = {
  ...Object.fromEntries(REPORT_REASONS.map((r) => [r.id, r.label])),
  unusual_ratings: "Unusual ratings",
};

/** What staff see when a moderation action fails (usually: someone else closed the case first). */
export const STAFF_FAILED = "That didn't work. Refresh and try again.";

/** Past-tense names of the actions in Recent actions. */
export const MOD_ACTION_LABELS: Record<string, string> = {
  dismiss: "Dismissed",
  remove: "Removed",
  warn: "Warned",
  limit: "Limited",
  suspend: "Suspended",
  ban: "Banned",
  undo: "Undid an action",
  count_ratings: "Counted the ratings",
  keep_out_ratings: "Kept the ratings out",
};

/**
 * One row of Recent actions in words: who or what it was about, the words it was about (if they are
 * kept), and what the Undo button does, or null when there is nothing to undo.
 */
export function recentActionText(a: RecentAction): {
  heading: string;
  preview: string | null;
  undo: string | null;
} {
  const label = MOD_ACTION_LABELS[a.action] ?? a.action;
  const canUndo = a.action !== "undo" && a.action !== "dismiss" && !a.undoneAt;
  const undoes = (about: string) => (canUndo ? `Undo ${label.toLowerCase()} for ${about}` : null);
  if (a.targetKind === "ratings") {
    const title = a.preview ?? "a title";
    return { heading: `${label}: ${title}`, preview: null, undo: undoes(title) };
  }
  const person = `@${a.username ?? "unknown"}`;
  const kind = a.targetKind ? ` (${caseKindLabel(a.targetKind)})` : "";
  return { heading: `${label} ${person}${kind}`, preview: a.preview, undo: undoes(person) };
}

// Staff's two answers about unusual ratings.
export const COUNT_RATINGS_LABEL = "Count them";
export const KEEP_RATINGS_OUT_LABEL = "Keep them out";
export const RATINGS_GONE_COPY = "This was already decided, so nothing was changed.";

/** "From Dec 20, 3:10 PM to Dec 21, 3:10 PM.", in the reader's time zone: only draw it in the browser. */
export function ratingsWindowLine(c: RatingsCase): string {
  const at = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  return `From ${at(c.windowStart)} to ${at(c.windowEnd)}.`;
}

/** Why a title's ratings were flagged, and what is happening with them, in plain sentences. */
export function ratingsCaseLines(c: RatingsCase): string[] {
  const n = (value: number) => value.toLocaleString("en-US");
  const share = (part: number) => `${n(part)} of them (${Math.round((part / c.ratings) * 100)}%)`;
  const stars = (value: number) => `${value} ${value === 1 ? "star" : "stars"}`;
  const kind = c.imported ? "imported " : "";
  const usual =
    c.usualPerDay > 0
      ? `It usually gets about ${n(c.usualPerDay)} ${kind}${c.usualPerDay === 1 ? "rating" : "ratings"} a day.`
      : `It had almost no ${kind}ratings before.`;
  return [
    `${n(c.ratings)} people ${c.imported ? "imported a rating for" : "rated"} it in that time. ${usual}`,
    c.high > c.low
      ? `${share(c.high)} gave ${stars(c.highMin)} or more.`
      : `${share(c.low)} gave ${stars(c.lowMax)} or less.`,
    `${share(c.fromNew)} have new accounts.`,
    c.imported
      ? `They all count toward the score for now. If you keep them out, the ${n(c.leftOut)} imported ${c.leftOut === 1 ? "rating" : "ratings"} from new accounts ${c.leftOut === 1 ? "stops" : "stop"} counting. Nobody who rated it is told.`
      : `Until you decide, the ${n(c.leftOut)} ${c.leftOut === 1 ? "rating" : "ratings"} from new accounts ${c.leftOut === 1 ? "doesn't" : "don't"} count toward the score. Nobody who rated it is told.`,
  ];
}

export const AUTOMATIC_CHECK_LABEL = "Automatic check";

/** Claude's note for staff about a reported case, or null. It only moves the case up in the queue. */
export function claudeNoteLine(note: string | null): string | null {
  return note ? `Claude thinks: ${note}` : null;
}
export const CHECKS_DELAYED_COPY = "Checks are running late. New posts may take longer to appear.";
export const CHECK_CHANGED_COPY =
  "This changed while you were reading it, so nothing was done. Here is how it is now.";
export const CHECK_STRUCK_COPY = "This already has a strike, so nothing was added.";
export const CHECK_GONE_COPY = "This was already handled, or its author changed it.";

/** "Claude is on: 12 of 100 calls today, 340 of 2,000 this month." */
export function checksUsageLine(s: ChecksStatus): string {
  const n = (value: number) => value.toLocaleString("en-US");
  return `Claude is ${s.claudeOn ? "on" : "off"}: ${n(s.claudeToday)} of ${n(s.claudeDailyLimit)} calls today, ${n(s.claudeMonth)} of ${n(s.claudeMonthlyLimit)} this month.`;
}

/** Why a check needs a person. Its reasons include two that no report has. */
export function checkReasonLabel(reason: string | null): string {
  if (reason === "risk") return REASON_LABELS.self_harm!;
  if (reason === "failed") return "The check couldn't read it";
  return REASON_LABELS[reason ?? "other"] ?? REASON_LABELS.other!;
}

const KIND_LABELS: Record<string, string> = {
  list_note: "list note",
  top5_note: "Top 5 note",
  display_name: "display name",
};
/** A case's kind in words: "review", "Top 5 note". */
export function caseKindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind;
}

/** "Automatic check: bio by @ann", or "Reported review by @ann". */
export function caseHeading(c: ModCase): string {
  const what = `${caseKindLabel(c.target.kind)} by @${c.author.username ?? "unknown"}`;
  return isCheckCase(c) ? `${AUTOMATIC_CHECK_LABEL}: ${what}` : `Reported ${what}`;
}

/** Whether the case is an automatic check (decide with decideCheck), not a report (act, dismiss). */
export function isCheckCase(c: ModCase): boolean {
  return c.target.caseKey.startsWith("check:");
}

/**
 * Which buttons a case gets (ModActionBar's kinds). "risk": someone may be at risk, which never breaks a
 * rule, so staff can only approve or remove. The database refuses a strike there too.
 */
export function caseButtons(c: ModCase): "report" | "check" | "risk" | "removed" {
  if (!isCheckCase(c)) return "report";
  if (c.check?.status === "rejected") return "removed";
  return c.check?.reason === "risk" ? "risk" : "check";
}

/** What an automatic check has to say about a case: whether someone may be at risk, and who can see it. */
export function hiddenByCheckLines(c: ModCase): string[] {
  const visibility = visibilityLines(c);
  return c.atRisk ? ["The check thinks someone may be at risk.", ...visibility] : visibility;
}

function visibilityLines(c: ModCase): string[] {
  const removed = c.check?.status === "rejected";
  if (isCheckCase(c)) {
    if (removed) return ["The check removed this by itself, so only its author can see it."];
    return [
      c.hidden
        ? "This is hidden: only its author can see it until you decide."
        : "This isn't hidden while you decide.",
    ];
  }
  if (c.target.kind === "profile") {
    return [
      ...c.hiddenParts.map(
        (part) =>
          `An automatic check is hiding their ${caseKindLabel(part)}, so only they can see it.`,
      ),
      ...c.openParts.map(
        (part) =>
          `An automatic check is still open on their ${caseKindLabel(part)}, but it isn't hidden.`,
      ),
    ];
  }
  if (c.hidden) {
    return [
      `An automatic check ${removed ? "already removed" : "is hiding"} this, so only its author can see it.`,
    ];
  }
  return WAITING_STATUSES.some((s) => s === c.check?.status)
    ? ["An automatic check is still open on this, but it isn't hidden."]
    : [];
}

const asText = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * The words of a case's content (as reported, or as it is now), whatever its kind. An automatic
 * check comes with what the words are about.
 */
export function caseContentLines(kind: string, c: Record<string, unknown> | null): string[] {
  if (!c) return [];
  if ("text" in c) {
    const title = asText(c.title_name);
    const replyingTo = asText(c.replying_to);
    return [
      title && `About ${title}${c.year ? ` (${String(c.year)})` : ""}`,
      replyingTo && `Replying to: ${replyingTo}`,
      c.text,
    ]
      .map(asText)
      .filter((v): v is string => v !== null);
  }
  const pick =
    kind === "review"
      ? [c.title_name ? `Review of ${String(c.title_name)}` : null, c.review]
      : kind === "comment"
        ? [c.body]
        : kind === "list"
          ? [c.name, c.description]
          : kind === "idea"
            ? [c.title, c.body]
            : [c.display_name, c.username ? `@${String(c.username)}` : null, c.bio];
  return pick.map(asText).filter((v): v is string => v !== null);
}

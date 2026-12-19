// Staff only. Every function here is refused by the database for anyone who isn't staff.
import type { ScreenbuffClient } from "./client";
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
export type CaseKind = "review" | "comment" | "list" | "profile" | "idea";

export type QueueCase = {
  /** `review:123`, `comment:45`, `list:9`, `idea:4` or `profile:<user id>`. */
  key: string;
  kind: CaseKind;
  authorId: string;
  authorUsername: string | null;
  score: number;
  reportCount: number;
  topReason: ReportReason;
  preview: string | null;
  oldestAt: string;
};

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
};

export type RecentAction = {
  id: number;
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
    kind: r.target_kind as CaseKind,
    authorId: r.target_user_id,
    authorUsername: r.username,
    score: r.score,
    reportCount: r.report_count,
    topReason: r.top_reason as ReportReason,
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
};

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
export const REASON_LABELS: Record<string, string> = Object.fromEntries(
  REPORT_REASONS.map((r) => [r.id, r.label]),
);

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
};

const asText = (v: unknown) => (typeof v === "string" && v ? v : null);

/** The words of a case's content (as reported, or as it is now), whatever its kind. */
export function caseContentLines(kind: string, c: Record<string, unknown> | null): string[] {
  if (!c) return [];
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

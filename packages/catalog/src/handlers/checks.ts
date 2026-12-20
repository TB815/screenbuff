// The `checks` Edge Function's logic: reads text that is waiting to be shown, and decides.
//
// Each check is handed out by the database for a limited time (a lease) and must be answered:
// 1. Handed out as `pending`: the free check reads it. Clear cases are settled. If Claude should
//    decide, the answer is `claude`, and the database hands the check out a second time.
// 2. Handed out as `needs_claude`: the free check reads it again (it costs nothing, and its scores
//    aren't stored), one Claude call is reserved, Claude is asked once, and the check is settled.
// The database allows one `needs_claude` turn per text, so no text can be paid for twice.
//
// Logs hold counts and status codes only: never text, ids, notes or error messages.
import type { Judge, JudgeInput, Judgement } from "../claude.ts";
import type { Moderator } from "../moderation.ts";

/** Every cut-off in one place, so they can be tuned. Scores go from 0 to 1. */
export const THRESHOLDS = {
  /** Over this in any self-harm category: staff, as "someone may be at risk". */
  selfHarm: 0.5,
  /** Over this: staff, never shown to Claude. Low on purpose. */
  sexualMinors: 0.2,
  /** A threat scored this high or higher is hidden without a person when Claude can't be asked. */
  threat: 0.98,
  /** The least a category needs to be named as the reason for flagged text. */
  reason: 0.3,
} as const;

const SELF_HARM = ["self-harm", "self-harm/intent", "self-harm/instructions"];
const THREATS = ["hate/threatening", "harassment/threatening"];
/** The free check's categories as our reasons. Violence isn't here: in film talk it says nothing. */
const REASON_OF: Record<string, Judgement["reason"]> = {
  harassment: "harassment",
  "harassment/threatening": "harassment",
  hate: "harassment",
  "hate/threatening": "harassment",
  sexual: "sexual",
  "sexual/minors": "illegal",
  "self-harm": "risk",
  "self-harm/intent": "risk",
  "self-harm/instructions": "risk",
  illicit: "illegal",
  "illicit/violent": "illegal",
};

export type Scores = Record<string, number>;
export type CheckFlags = {
  /** The free check's own overall yes or no. */
  flagged: boolean;
  hasLink: boolean;
  /** The same words by the same person on three or more things in a day. */
  repeated: boolean;
  /** A new account's text that looks like advertising (looksPromotional). */
  promotional: boolean;
};
export type Decision = {
  outcome: "approve" | "reject" | "staff";
  reason: Judgement["reason"] | null;
};

const highest = (scores: Scores, categories: string[]) =>
  Math.max(0, ...categories.map((c) => scores[c] ?? 0));

/** What the free check settles by itself, whatever Claude would say; null when it doesn't. */
function settledByFreeCheck(scores: Scores, flags: CheckFlags): Decision | null {
  if (highest(scores, SELF_HARM) > THRESHOLDS.selfHarm) return { outcome: "staff", reason: "risk" };
  if ((scores["sexual/minors"] ?? 0) > THRESHOLDS.sexualMinors)
    return { outcome: "staff", reason: "illegal" };
  const unclear =
    flags.flagged ||
    flags.hasLink ||
    flags.repeated ||
    flags.promotional ||
    highest(scores, THREATS) >= THRESHOLDS.threat;
  return unclear ? null : { outcome: "approve", reason: null };
}

/** Why the free check found a text unclear. */
function freeReason(scores: Scores, flags: CheckFlags): Judgement["reason"] {
  let best: Judgement["reason"] | null = null;
  let top: number = THRESHOLDS.reason;
  for (const [category, reason] of Object.entries(REASON_OF)) {
    const score = scores[category] ?? 0;
    if (score >= top) [best, top] = [reason, score];
  }
  if (best) return best;
  return flags.hasLink || flags.repeated || flags.promotional ? "spam" : "other";
}

/** The decision table. `claude` is "unavailable" when it is off, at its limit, or the call failed. */
export function decide(
  scores: Scores,
  flags: CheckFlags,
  claude: Judgement | "unavailable",
): Decision {
  const settled = settledByFreeCheck(scores, flags);
  if (settled) return settled;
  const reason = freeReason(scores, flags);
  if (claude === "unavailable") {
    return highest(scores, THREATS) >= THRESHOLDS.threat
      ? { outcome: "reject", reason: "harassment" }
      : { outcome: "staff", reason };
  }
  // Someone at risk always goes to a person, whatever else the answer says.
  if (claude.reason === "risk") return { outcome: "staff", reason: "risk" };
  switch (claude.verdict) {
    case "fine":
      return { outcome: "approve", reason: null };
    case "breaks":
      return { outcome: "reject", reason: claude.reason };
    default:
      return { outcome: "staff", reason: claude.reason === "other" ? reason : claude.reason };
  }
}

const PLACES =
  "instagram|insta|ig|tiktok|youtube|twitter|facebook|telegram|whatsapp|snapchat|discord|onlyfans|patreon";
const PROMOTION: RegExp[] = [
  // Contact details: an email address, a US-style phone number, or where to message the writer.
  /[\w.+-]{1,64}@[\w-]{1,64}\.[a-z]{2,}/,
  /(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/,
  /\b(?:dm|pm|message|contact|whatsapp) (?:me|us)\b/,
  new RegExp(`\\b(?:me|us) (?:on|at|via) (?:${PLACES})\\b`),
  // Calls to follow or visit. "The dread will follow me for days" must not match.
  /\bfollow (?:(?:my|our) (?:page|account|channel|profile|blog|insta\w*)|me (?:at|@)|for follow|4 follow)/,
  /\bsubscribe to (?:my|our)\b/,
  /\blinks? in (?:my |the )?(?:bio|profile)\b/,
  /\b(?:visit|check out|join) (?:my|our) (?:new )?(?:page|channel|shop|store|site|website|profile|blog|link|group|server)\b/,
  // Selling. A price alone is ordinary film talk (tickets, budgets), so it needs a selling word with it.
  /\b(?:buy|shop) now\b|\bbuy (?:yours|from (?:me|us))\b|\border yours\b|\bget yours (?:now|today|here)\b/,
  /\b(?:promo|discount|coupon) codes?\b|\b\d{1,2}% off\b|\bfree shipping\b/,
  /\b(?:for sale|selling (?:my|our|these|this))\b.{0,40}[$€£] ?\d/,
  /\b(?:earn|make) (?:up to )?[$€£] ?[\d,]{1,10} (?:a|per) (?:day|week|month|hour)\b/,
];

/** Does this look like advertising: contact details, a sale, or a call to buy, follow or message? */
export function looksPromotional(text: string): boolean {
  // NFKC turns lookalike letters (full-width, bold) into plain ones.
  const plain = text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  return PROMOTION.some((pattern) => pattern.test(plain));
}

// ------------------------------------------------------------------------------------ the run

export type ClaimedCheck = {
  id: number;
  version: number;
  kind: string;
  body: string;
  /** title_name, year, type (movie or tv) and replying_to, each left out when unknown. */
  context: Record<string, unknown>;
  newAccount: boolean;
  hasLink: boolean;
  repeated: boolean;
  status: "pending" | "needs_claude";
};
export type CheckOutcome = Decision["outcome"] | "claude" | "retry";

/** What the run needs from the database (the checks_* SQL functions). */
export type ChecksDb = {
  /** One cheap look: are the checks on, and is there anything to hand out? */
  anyWaiting(): Promise<boolean>;
  /** public.checks_claim */
  claim(max: number, leaseSeconds: number): Promise<ClaimedCheck[]>;
  /** public.checks_finish; false when the text has changed since, or was already answered. */
  finish(
    id: number,
    version: number,
    outcome: CheckOutcome,
    reason: string | null,
  ): Promise<boolean>;
  /** public.checks_free_ok */
  freeOk(): Promise<void>;
  /** public.checks_release_overdue; how many posts were shown early. */
  releaseOverdue(): Promise<number>;
  /** public.claude_reserve; false when Claude is off or a limit is reached. */
  reserveClaude(purpose: "unclear"): Promise<boolean>;
};

export type ChecksDeps = {
  db: ChecksDb;
  /** null when OPENAI_API_KEY isn't set: the run then does nothing. */
  moderator: Moderator | null;
  /** null when ANTHROPIC_API_KEY isn't set: Claude then counts as unavailable. */
  judge: Judge | null;
  now: () => number;
};

/** Small, and worked on side by side, so no check waits long enough for its lease to run out. */
export const BATCH_SIZE = 5;
/** One check takes at most 20 s (free check) + 30 s (Claude), plus the database. */
export const LEASE_SECONDS = 120;
/** Tells an outage from one difficult text. */
export const PROBE_TEXT = "I liked this film.";

const statusOf = (err: unknown): number | null => {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
};
/** Refused because of this one text, as opposed to the service being down, busy or refusing us. */
const aboutThisText = (err: unknown) => [400, 413, 422].includes(statusOf(err) ?? 0);

/** Only the text and what it is about. A username is sent alone. */
function judgeInput(check: ClaimedCheck): JudgeInput {
  const input: JudgeInput = { text: check.body, kind: check.kind };
  if (check.kind === "username") return input;
  const { title_name, year, type, replying_to } = check.context;
  if (typeof title_name === "string") input.titleName = title_name;
  if (typeof year === "number") input.year = year;
  if (type === "movie" || type === "tv") input.titleType = type;
  if (typeof replying_to === "string") input.replyingTo = replying_to;
  return input;
}

const noCounts = () => ({
  claimed: 0,
  approve: 0,
  reject: 0,
  staff: 0,
  claude: 0,
  retry: 0,
  /** The text had changed, so the answer didn't count. */
  stale: 0,
  /** The database took no answer; the lease runs out and the check comes back. */
  unanswered: 0,
  claudeCalls: 0,
  /** Shown early because the free check has been down too long. */
  released: 0,
});
export type ChecksDone = ReturnType<typeof noCounts>;

/**
 * Works through the waiting checks until none are left or `budgetMs` is used up. No batch is started
 * after that, but the last one may take another 50 s, and the test of the free check 20 s more.
 */
export async function handleChecks(deps: ChecksDeps, budgetMs: number): Promise<ChecksDone> {
  const { db, moderator, judge, now } = deps;
  const done = noCounts();
  if (!moderator || !(await db.anyWaiting())) return done;

  const deadline = now() + budgetMs;
  let claudeMayAnswer = judge !== null;
  let freeWorked = false;
  let freeFailed = false;

  async function finish(
    check: ClaimedCheck,
    outcome: CheckOutcome,
    reason: string | null,
  ): Promise<void> {
    // Answering twice is safe, so a database hiccup (a deadlock, say) gets one more try.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        done[(await db.finish(check.id, check.version, outcome, reason)) ? outcome : "stale"]++;
        return;
      } catch {
        // Not logged with its message, which could quote the text.
      }
    }
    done.unanswered++;
    console.warn("checks: the database took no answer");
  }

  /** Reserves one call, then makes it. Once Claude says no or fails, nobody asks again in this run. */
  async function askClaude(check: ClaimedCheck): Promise<Judgement | "unavailable"> {
    try {
      if (!judge || !(await db.reserveClaude("unclear"))) {
        claudeMayAnswer = false;
        return "unavailable";
      }
      done.claudeCalls++;
      return await judge.judge(judgeInput(check));
    } catch (err) {
      if (!aboutThisText(err)) claudeMayAnswer = false;
      console.warn(`checks: Claude gave no answer (${statusOf(err) ?? "no status"})`);
      return "unavailable";
    }
  }

  async function work(check: ClaimedCheck, free: Moderator): Promise<void> {
    let result;
    try {
      result = await free.check(check.body);
      freeWorked = true;
    } catch (err) {
      console.warn(`checks: the free check failed (${statusOf(err) ?? "no status"})`);
      if (!aboutThisText(err)) freeFailed = true;
      // On a needs_claude check the database turns "retry" into staff and keeps the first reason.
      if (check.status === "pending" && aboutThisText(err)) return finish(check, "staff", "failed");
      return finish(check, "retry", null);
    }
    const flags: CheckFlags = {
      flagged: result.flagged,
      hasLink: check.hasLink,
      repeated: check.repeated,
      promotional: check.newAccount && looksPromotional(check.body),
    };
    let claude: Judgement | "unavailable" = "unavailable";
    if (claudeMayAnswer && !settledByFreeCheck(result.scores, flags)) {
      if (check.status === "pending")
        return finish(check, "claude", freeReason(result.scores, flags));
      claude = await askClaude(check);
    }
    const { outcome, reason } = decide(result.scores, flags, claude);
    return finish(check, outcome, reason);
  }

  let stamped = false;
  while (now() < deadline && !freeFailed && done.unanswered === 0) {
    const batch = await db.claim(BATCH_SIZE, LEASE_SECONDS);
    if (batch.length === 0) break;
    done.claimed += batch.length;
    await Promise.all(batch.map((check) => work(check, moderator)));
    if (freeWorked && !stamped) {
      stamped = true;
      await db.freeOk();
    }
  }

  // Nothing got through: is the service down, or was it those texts? Only a real outage shows posts early.
  if (freeFailed && !freeWorked) {
    const works = await moderator.check(PROBE_TEXT).then(
      () => true,
      () => false,
    );
    if (works) await db.freeOk();
    else done.released = await db.releaseOverdue();
  }
  return done;
}

/**
 * Keeps one server to one run at a time. Calls that arrive during a run don't start their own: they
 * cause one more run afterwards, because their post may have been saved too late for this one. No run
 * goes on past `limitMs` after the first one started; the regular sweep picks up the rest.
 */
export function createWaker(
  run: (budgetMs: number) => Promise<void>,
  now: () => number,
  limitMs: number,
): (budgetMs: number) => Promise<void> {
  let running = false;
  let next = 0;
  return async (budgetMs) => {
    next = Math.max(next, budgetMs);
    if (running) return;
    running = true;
    const end = now() + limitMs;
    try {
      while (next > 0 && now() < end) {
        const budget = Math.min(next, end - now());
        next = 0;
        await run(budget);
      }
    } finally {
      running = false;
      next = 0;
    }
  };
}

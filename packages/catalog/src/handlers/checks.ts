// The `checks` Edge Function's logic: reads text that is waiting to be shown, and decides.
//
// Each check is handed out by the database for a limited time (a lease) and must be answered:
// 1. Handed out as `pending`: the free check reads it. Clear cases are settled. If Claude should
//    decide, the answer is `claude`, and the database hands the check out a second time.
// 2. Handed out as `needs_claude`: the free check reads it again (it costs nothing, and its scores
//    aren't stored), one Claude call is reserved, Claude is asked once, and the check is settled.
// 3. A review that passed either way may be read by Claude once more, for spoilers, before the answer.
//    The answer lets it through and blurs it in one go. Whatever goes wrong, it is shown as it is.
// On the regular sweep, Claude then reads report cases nobody has sorted yet, while there is time.
// The database writes every question down before it is asked (checks_ask_claude, checks_triage_next), so
// the same words are never paid for twice, however often a check comes back.
//
// The sweep also looks for review bombing, all in the database (ratings_scan): no AI, and no key needed.
//
// Logs hold counts and status codes only: never text, ids, notes or error messages.
import type { Judge, JudgeInput, Judgement, TriageInput } from "../claude.ts";
import type { ModerationResult, Moderator } from "../moderation.ts";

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
/**
 * The free check's categories as our reasons. Violence isn't here: in film talk it says nothing. Nor is
 * self-harm: over its cut-off settledByFreeCheck has already acted, and under it nobody is "at risk".
 */
const REASON_OF: Record<string, Judgement["reason"]> = {
  harassment: "harassment",
  "harassment/threatening": "harassment",
  hate: "harassment",
  "hate/threatening": "harassment",
  sexual: "sexual",
  "sexual/minors": "illegal",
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
export type CheckOutcome = Decision["outcome"] | "claude" | "retry" | "busy" | "failed";

/** Whether Claude may be asked. If so the call is already counted: make it, once. */
export type ClaudeTurn =
  | { ask: true }
  | {
      ask: false;
      /** stale: the text changed. used: asked before, see answer. skip: not for this text, or its
       * writer had their share for today; others go on. limit: off or used up, for everyone. */
      why: "stale" | "used" | "skip" | "limit";
      /** For "used": {outcome, reason} for unclear, {spoiler} for spoiler, null if nothing came back. */
      answer: unknown;
    };

/** A report case to read, already counted. The key and hash are for the answer, not for Claude. */
export type TriageCase = TriageInput & { caseKey: string; hash: string };

/** What the run needs from the database (the checks_* SQL functions). */
export type ChecksDb = {
  /** One cheap look: are the checks on, and is there anything to hand out? */
  anyWaiting(): Promise<boolean>;
  /** public.checks_claim */
  claim(max: number, leaseSeconds: number): Promise<ClaimedCheck[]>;
  /**
   * public.checks_finish; false when the text has changed since, or was already answered. spoiler:
   * Claude's answer, with an approval.
   */
  finish(
    id: number,
    version: number,
    outcome: CheckOutcome,
    reason: string | null,
    spoiler?: boolean,
  ): Promise<boolean>;
  /** public.checks_free_ok */
  freeOk(): Promise<void>;
  /** public.checks_release_overdue; how many posts were shown early. */
  releaseOverdue(): Promise<number>;
  /** public.checks_ask_claude */
  askClaude(id: number, version: number, purpose: "unclear" | "spoiler"): Promise<ClaudeTurn>;
  /** public.checks_triage_next; null when there is no case, or no allowance. */
  triageNext(): Promise<TriageCase | null>;
  /** public.checks_triage_save */
  triageSave(caseKey: string, hash: string, severity: number, note: string): Promise<boolean>;
  /** public.ratings_scan; how many titles were flagged. Does nothing while the checks are off. */
  scanRatings(): Promise<number>;
};

export type ChecksDeps = {
  db: ChecksDb;
  /** null when OPENAI_API_KEY isn't set: that counts as an outage of the free check. */
  moderator: Moderator | null;
  /** null when ANTHROPIC_API_KEY isn't set: Claude then counts as unavailable. */
  judge: Judge | null;
  now: () => number;
};

/** Small, and worked on side by side, so no check waits long enough for its lease to run out. */
export const BATCH_SIZE = 5;
/** One check takes at most 20 s (free check) + 30 s (Claude) + 30 s (spoilers), plus the database. */
export const LEASE_SECONDS = 120;
/** Tells an outage from one difficult text. */
export const PROBE_TEXT = "I liked this film.";

const statusOf = (err: unknown): number | null => {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
};
/** The free check can't take this text at all, so trying again is no use. */
const refusedText = (err: unknown) => [400, 413, 422].includes(statusOf(err) ?? 0);
/**
 * "Too many requests": the service asks us to wait. Usually that has nothing to do with the text, but a
 * very long one can go over a limit by itself, every time.
 */
const askedToSlowDown = (err: unknown) => statusOf(err) === 429;
/** A timeout (504), an unreadable answer (502) or another 5xx: may be this text's doing. */
const mayBeTheText = (err: unknown) => (statusOf(err) ?? 0) >= 500;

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

/** An answer Claude gave about these same words before, if it can be read. */
function earlierDecision(answer: unknown): Decision | null {
  const { outcome, reason } = (answer ?? {}) as { outcome?: unknown; reason?: unknown };
  if (outcome === "approve") return { outcome, reason: null };
  const known = ["harassment", "sexual", "spam", "risk", "illegal", "other"] as const;
  const why = known.find((r) => r === reason);
  return (outcome === "reject" || outcome === "staff") && why ? { outcome, reason: why } : null;
}

/** Without a key every text fails like in an outage, and nothing is sent to anyone. */
const NO_KEY: Moderator = { check: () => Promise.reject(new Error("no key")) };

const noCounts = () => ({
  claimed: 0,
  approve: 0,
  reject: 0,
  staff: 0,
  claude: 0,
  /** The free check is down for everyone. Counts nothing. */
  retry: 0,
  /** The free check works, but put this text off. After twenty of these it goes to staff. */
  busy: 0,
  /** The free check works, but not on this text. After five of these it goes to staff. */
  failed: 0,
  /** The text had changed, so the answer didn't count. */
  stale: 0,
  /** The database took no answer; the lease runs out and the check comes back. */
  unanswered: 0,
  claudeCalls: 0,
  /** Report cases that got a note. */
  triaged: 0,
  /** Shown early because the free check has been down too long. */
  released: 0,
});
export type ChecksDone = ReturnType<typeof noCounts>;

/**
 * Works through the waiting checks until none are left or `budgetMs` is used up. No batch is started
 * after that, but the last one may take another 80 s: the free check (20 s), then either Claude (30 s) and
 * the spoiler check (30 s) or, when no text got through, the test of the free check (20 s). Reading a
 * report case takes 30 s at most. Keep budgetMs at a minute or less: a text that failed is handed out
 * again after one.
 */
export async function handleChecks(
  deps: ChecksDeps,
  budgetMs: number,
  { triage = false }: { triage?: boolean } = {},
): Promise<ChecksDone> {
  const { db, now } = deps;
  const moderator = deps.moderator ?? NO_KEY;
  // Without the free check nobody asks Claude either, not even about reports.
  const judge = deps.moderator ? deps.judge : null;
  const done = noCounts();
  const waiting = await db.anyWaiting();
  if (!waiting && !(triage && judge)) return done;
  if (!deps.moderator) console.error("checks: OPENAI_API_KEY is missing, so no text can be read");

  const deadline = now() + budgetMs;
  /** Off after any failed call, or a no for the first question: then nobody asks for anything. */
  let claudeMayAnswer = judge !== null;
  /** Off when only the calls kept for the first question are left. */
  let callsToSpare = true;

  async function finish(
    check: ClaimedCheck,
    outcome: CheckOutcome,
    reason: string | null,
    spoiler?: boolean,
  ): Promise<void> {
    // Answering twice is safe, so a database hiccup (a deadlock, say) gets one more try.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const more: [boolean?] = spoiler === undefined ? [] : [spoiler];
        const counted = await db.finish(check.id, check.version, outcome, reason, ...more);
        done[counted ? outcome : "stale"]++;
        return;
      } catch {
        // Not logged with its message, which could quote the text.
      }
    }
    done.unanswered++;
    console.warn("checks: the database took no answer");
  }

  /** Even a 400 may be about every call (a refused format, no credit left), and each costs a reserved one. */
  function claudeFailed(err: unknown): null {
    claudeMayAnswer = false;
    console.warn(`checks: Claude gave no answer (${statusOf(err) ?? "no status"})`);
    return null;
  }

  /** Reserves one call, then makes it. Null when there is no answer, now or from before. */
  async function askClaude<T>(
    check: ClaimedCheck,
    purpose: "unclear" | "spoiler",
    call: () => Promise<T>,
  ): Promise<{ said: T } | { earlier: unknown } | null> {
    try {
      const turn = await db.askClaude(check.id, check.version, purpose);
      if (!turn.ask) {
        if (turn.why === "limit") {
          callsToSpare = false;
          if (purpose === "unclear") claudeMayAnswer = false;
        }
        return turn.why === "used" ? { earlier: turn.answer } : null;
      }
      // Another call may have failed in the meantime.
      if (!claudeMayAnswer) return null;
      done.claudeCalls++;
      return { said: await call() };
    } catch (err) {
      return claudeFailed(err);
    }
  }

  /** Settles a check the free check has read, asking Claude if that is needed and allowed. */
  async function settle(check: ClaimedCheck, result: ModerationResult): Promise<void> {
    const flags: CheckFlags = {
      flagged: result.flagged,
      hasLink: check.hasLink,
      repeated: check.repeated,
      promotional: check.newAccount && looksPromotional(check.body),
    };
    const input = judgeInput(check);
    let claude: Judgement | "unavailable" = "unavailable";
    let earlier: Decision | null = null;
    if (judge && claudeMayAnswer && !settledByFreeCheck(result.scores, flags)) {
      if (check.status === "pending")
        return finish(check, "claude", freeReason(result.scores, flags));
      const answer = await askClaude(check, "unclear", () => judge.judge(input));
      if (answer && "said" in answer) claude = answer.said;
      else if (answer) earlier = earlierDecision(answer.earlier);
    }
    const { outcome, reason } = earlier ?? decide(result.scores, flags, claude);

    let spoiler: boolean | undefined;
    if (
      judge &&
      claudeMayAnswer &&
      callsToSpare &&
      outcome === "approve" &&
      check.kind === "review"
    ) {
      const { text, titleName, year, titleType } = input;
      const about = { text, titleName, year, titleType };
      const answer = await askClaude(check, "spoiler", () => judge.spoiler(about));
      // An earlier answer needs no passing on: the database remembers it.
      if (answer && "said" in answer) spoiler = answer.said.spoiler;
    }
    return finish(check, outcome, reason, spoiler);
  }

  const read = (text: string): Promise<{ result: ModerationResult } | { error: unknown }> =>
    moderator.check(text).then(
      (result) => ({ result }),
      (error: unknown) => {
        console.warn(`checks: the free check failed (${statusOf(error) ?? "no status"})`);
        return { error };
      },
    );

  let stamped = false;
  let outage = false;
  let slowDown = false;
  while (waiting && now() < deadline && !outage && !slowDown && done.unanswered === 0) {
    const batch = await db.claim(BATCH_SIZE, LEASE_SECONDS);
    if (batch.length === 0) break;
    done.claimed += batch.length;
    const answers = await Promise.all(batch.map((check) => read(check.body)));

    // A failure is either this text's own problem or an outage. If any text got through, the service
    // works. If none did, a harmless text settles it.
    let works = answers.some((a) => "result" in a);
    if (!works && answers.some((a) => "error" in a && !refusedText(a.error))) {
      works = "result" in (await read(PROBE_TEXT));
      outage = !works;
    }
    // Asked to slow down: finish this batch, and leave the rest for the next run.
    slowDown = answers.some((a) => "error" in a && askedToSlowDown(a.error));

    await Promise.all(
      batch.map((check, i) => {
        const answer = answers[i]!;
        if ("result" in answer) return settle(check, answer.result);
        if (check.status === "pending" && refusedText(answer.error))
          return finish(check, "staff", "failed");
        // All three make the check wait a minute, which is longer than this run goes on claiming, so it
        // isn't tried twice in one run. On a needs_claude check the database turns them into staff
        // and keeps the first reason.
        if (outage) return finish(check, "retry", null);
        return finish(check, mayBeTheText(answer.error) ? "failed" : "busy", null);
      }),
    );
    if (works && !stamped) {
      stamped = true;
      await db.freeOk();
    }
  }

  // Only a real outage shows posts early.
  if (outage) done.released = await db.releaseOverdue();

  // Posts come first: only on a sweep that got through them, one case at a time.
  const postsDone = !outage && !slowDown && done.unanswered === 0;
  while (triage && judge && postsDone && claudeMayAnswer && callsToSpare && now() < deadline) {
    let found: TriageCase | null;
    try {
      found = await db.triageNext();
    } catch {
      console.warn("checks: no report case could be read");
      break;
    }
    if (!found) break;
    const { caseKey, hash, ...about } = found;
    done.claudeCalls++;
    const answer = await judge.triage(about).catch(claudeFailed);
    if (!answer) continue;
    try {
      if (await db.triageSave(caseKey, hash, answer.severity, answer.note)) done.triaged++;
    } catch {
      console.warn("checks: a report note could not be saved");
      break;
    }
  }
  return done;
}

export type RunDone = {
  /** Null when the text checks broke off. */
  texts: ChecksDone | null;
  /** Titles newly flagged for unusual ratings. */
  flagged: number;
  /** What went wrong, as the database connection words it: a function's name and a code. */
  errors: string[];
};

/**
 * One whole run: the waiting texts and, on the regular sweep, the ratings. Side by side, so that neither
 * waits for the other or stops when the other fails. Never throws.
 */
export async function runChecks(
  deps: ChecksDeps,
  budgetMs: number,
  sweep: boolean,
): Promise<RunDone> {
  const [texts, flagged] = await Promise.allSettled([
    handleChecks(deps, budgetMs, { triage: sweep }),
    sweep ? deps.db.scanRatings() : 0,
  ]);
  return {
    texts: texts.status === "fulfilled" ? texts.value : null,
    flagged: flagged.status === "fulfilled" ? flagged.value : 0,
    errors: [texts, flagged].flatMap((r) =>
      r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : "error"] : [],
    ),
  };
}

/**
 * Keeps one server to one run at a time. Calls that arrive during a run don't start their own: they
 * cause one more run afterwards, because their post may have been saved too late for this one. No run
 * goes on past `limitMs` after the first one started; the regular sweep picks up the rest. `sweep` says
 * whether the regular sweep is behind a run, or only people who posted something.
 */
export function createWaker(
  run: (budgetMs: number, sweep: boolean) => Promise<void>,
  now: () => number,
  limitMs: number,
): (budgetMs: number, sweep: boolean) => Promise<void> {
  let running = false;
  let next = 0;
  let nextIsSweep = false;
  return async (budgetMs, sweep) => {
    next = Math.max(next, budgetMs);
    nextIsSweep ||= sweep;
    if (running) return;
    running = true;
    const end = now() + limitMs;
    try {
      while (next > 0 && now() < end) {
        const budget = Math.min(next, end - now());
        const isSweep = nextIsSweep;
        next = 0;
        nextIsSweep = false;
        await run(budget, isSweep);
      }
    } finally {
      running = false;
      next = 0;
      nextIsSweep = false;
    }
  };
}

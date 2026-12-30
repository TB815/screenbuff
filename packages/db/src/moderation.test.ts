import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  caseAfterRefusal,
  caseContentLines,
  caseButtons,
  caseKindLabel,
  CHECK_CHANGED_COPY,
  CHECK_GONE_COPY,
  CHECK_STRUCK_COPY,
  CheckChangedError,
  checkReasonLabel,
  checksUsageLine,
  decideCheck,
  decideRatings,
  claudeNoteLine,
  getCase,
  getChecksStatus,
  getQueue,
  getRatingsCase,
  getRecent,
  hiddenByCheckLines,
  isRatingsCase,
  ratingsCaseLines,
  ratingsWindowLine,
  REASON_LABELS,
  recentActionText,
  STAFF_FAILED,
} from "./moderation";
import { reportContent, reportErrorCopy, safetyErrorFrom } from "./safety";

describe("ideas in reports and moderation", () => {
  it("shows an idea's title and details", () => {
    expect(caseContentLines("idea", { id: "4", title: "A light mode", body: "Please." })).toEqual([
      "A light mode",
      "Please.",
    ]);
    expect(caseContentLines("idea", { title: "A light mode", body: null })).toEqual([
      "A light mode",
    ]);
  });
  it("reports an idea by its id", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    const client = { rpc } as unknown as ScreenbuffClient;
    await reportContent(client, { kind: "idea", id: 4 }, "spam", null);
    expect(rpc).toHaveBeenCalledWith("report_content", {
      p_kind: "idea",
      p_id: "4",
      p_reason: "spam",
      p_note: null,
    });
  });
  it("tells an unreportable idea apart from your own", () => {
    const team = safetyErrorFrom({ message: "cannot_report" });
    expect(team?.reason).toBe("cannot_report");
    expect(reportErrorCopy(team)).toBe("This can't be reported.");
    expect(safetyErrorFrom({ message: "cannot_report_own" })?.reason).toBe("cannot_report_own");
  });
});

describe("automatic checks", () => {
  type Reply = { data?: unknown; error?: { code?: string; message: string } };
  const HIDING = "An automatic check is hiding this, so only its author can see it.";
  const STILL_OPEN = "An automatic check is still open on this, but it isn't hidden.";
  function fake(replies: Record<string, Reply>) {
    const rpc = vi.fn<(name: string, args?: unknown) => Promise<unknown>>(async (name) => ({
      data: replies[name]?.data ?? null,
      error: replies[name]?.error ?? null,
    }));
    const from = vi.fn();
    return { rpc, from, client: { rpc, from } as unknown as ScreenbuffClient };
  }
  const check = { id: 7, version: 3, status: "needs_staff", reason: "harassment" };

  it("decides on exactly the version staff read, with a strike only on Remove", async () => {
    const { rpc, client } = fake({});
    await decideCheck(client, check, { approve: true });
    expect(rpc).toHaveBeenLastCalledWith("mod_check_decide", {
      p_id: 7,
      p_approve: true,
      p_reason: "harassment",
      p_version: 3,
    });
    await decideCheck(client, { ...check, reason: null }, { approve: false, strike: "warn" });
    expect(rpc).toHaveBeenLastCalledWith("mod_check_decide", {
      p_id: 7,
      p_approve: false,
      p_reason: "other",
      p_version: 3,
      p_strike: "warn",
    });
  });

  it("tells words that changed meanwhile apart from other trouble", async () => {
    const changed = fake({ mod_check_decide: { error: { message: "case_not_found" } } });
    await expect(decideCheck(changed.client, check, { approve: true })).rejects.toBeInstanceOf(
      CheckChangedError,
    );
    const broken = fake({ mod_check_decide: { error: { message: "boom" } } });
    await expect(decideCheck(broken.client, check, { approve: true })).rejects.toMatchObject({
      message: "boom",
    });
  });

  const status = {
    waiting: 2,
    delayed: true,
    claude_enabled: true,
    claude_today: 12,
    claude_month: 340,
    claude_daily_limit: 100,
    claude_monthly_limit: 2000,
  };
  it("reads how the checks are doing, and has no answer before the database update", async () => {
    const found = await getChecksStatus(fake({ mod_checks_status: { data: status } }).client);
    expect(found).toMatchObject({ waiting: 2, delayed: true, claudeOn: true });
    expect(checksUsageLine(found!)).toBe(
      "Claude is on: 12 of 100 calls today, 340 of 2,000 this month.",
    );
    expect(checksUsageLine({ ...found!, claudeOn: false })).toMatch(/^Claude is off: /);
    const early = fake({ mod_checks_status: { error: { code: "PGRST202", message: "missing" } } });
    expect(await getChecksStatus(early.client)).toBeNull();
  });

  it("names each kind and shows the words with what they were written about", () => {
    expect(caseKindLabel("top5_note")).toBe("Top 5 note");
    expect(caseKindLabel("review")).toBe("review");
    const about = { text: "So slow", title_name: "Heat", year: 1995, type: "movie" };
    expect(caseContentLines("review", about)).toEqual(["About Heat (1995)", "So slow"]);
    expect(caseContentLines("comment", { text: "No", replying_to: "I loved it" })).toEqual([
      "Replying to: I loved it",
      "No",
    ]);
  });

  const row = { id: 1, action: "remove", username: "ann", target_kind: "review", reason: "spam" };
  it("reads recent actions with and without the new columns", async () => {
    const [old] = await getRecent(fake({ mod_recent: { data: [row] } }).client);
    expect(old).toMatchObject({ automatic: false, preview: null, checkId: null });
    const now = { ...row, automatic: true, preview: "Buy now", check_id: 7 };
    const [fresh] = await getRecent(fake({ mod_recent: { data: [now] } }).client);
    expect(fresh).toMatchObject({ automatic: true, preview: "Buy now", checkId: 7 });
  });

  const author = { username: "ann", joined_at: "", strikes_12mo: 0, standing: "ok", open_cases: 0 };
  const base = { snapshot: {}, reports: [], author, suggested_action: "warn" };
  it("says when a reported post was already removed by a check", async () => {
    const data = {
      ...base,
      target: { case_key: "review:5", kind: "review", id: "5" },
      current_content: { review: "x" },
      check: { ...check, status: "rejected" },
      hidden: true,
    };
    const found = await getCase(fake({ mod_case: { data } }).client, "review:5");
    expect(hiddenByCheckLines(found)).toEqual([
      "An automatic check already removed this, so only its author can see it.",
    ]);
    const without = await getCase(
      fake({ mod_case: { data: { ...data, check: undefined, hidden: undefined } } }).client,
      "review:5",
    );
    expect(hiddenByCheckLines(without)).toEqual([]);
  });
  it("shows Claude's note in the queue and the case, and nothing where there is none", async () => {
    const row = { case_key: "review:5", target_kind: "review", score: 80 };
    const rows = [{ ...row, claude_note: "Looks like an ad." }, { ...row, claude_note: null }, row];
    const queue = await getQueue(fake({ mod_queue: { data: rows } }).client);
    expect(queue.map((c) => claudeNoteLine(c.claudeNote))).toEqual([
      "Claude thinks: Looks like an ad.",
      null,
      null,
    ]);
    const data = { ...base, target: { case_key: "review:5", kind: "review", id: "5" } };
    const triage = { note: "Looks like an ad.", severity: 40 };
    const found = await getCase(fake({ mod_case: { data: { ...data, triage } } }).client, "x");
    expect(claudeNoteLine(found.claudeNote)).toBe("Claude thinks: Looks like an ad.");
    expect((await getCase(fake({ mod_case: { data } }).client, "x")).claudeNote).toBeNull();
  });
  it("says which part of a reported profile a check has hidden, with no extra read", async () => {
    const data = {
      ...base,
      target: { case_key: "profile:u1", kind: "profile", id: "u1" },
      current_content: { username: "ann", display_name: "Rude name", bio: "Fine bio" },
      check: null,
      hidden: true,
      hidden_parts: ["display_name"],
      open_parts: ["bio"],
    };
    const { client, from } = fake({ mod_case: { data } });
    expect(hiddenByCheckLines(await getCase(client, "profile:u1"))).toEqual([
      "An automatic check is hiding their display name, so only they can see it.",
      "An automatic check is still open on their bio, but it isn't hidden.",
    ]);
    expect(from).not.toHaveBeenCalled();
  });
  it.each([
    ["review:5", "pending", true, HIDING],
    ["review:5", "needs_claude", true, HIDING],
    ["review:5", "needs_staff", true, HIDING],
    ["review:5", "needs_staff", false, STILL_OPEN],
    ["review:5", "pending", false, STILL_OPEN],
    ["review:5", "approved", false, null],
    [
      "check:7",
      "needs_staff",
      true,
      "This is hidden: only its author can see it until you decide.",
    ],
    ["check:7", "needs_staff", false, "This isn't hidden while you decide."],
    [
      "check:7",
      "rejected",
      true,
      "The check removed this by itself, so only its author can see it.",
    ],
  ])("%s with a %s check, hidden: %s", async (key, state, hidden, line) => {
    const data = {
      ...base,
      target: { case_key: key, kind: "review", id: "5" },
      current_content: { review: "x" },
      check: { ...check, status: state },
      hidden,
    };
    const found = await getCase(fake({ mod_case: { data } }).client, key);
    expect(hiddenByCheckLines(found)).toEqual(line ? [line] : []);
  });

  it("says when a check thinks the writer of a reported post may be at risk", async () => {
    const line = "The check thinks someone may be at risk.";
    const lines = async (kind: string, more: object) => {
      const key = `${kind}:5`;
      const target = { case_key: key, kind, id: "5" };
      const data = { ...base, target, current_content: {}, ...more };
      return hiddenByCheckLines(await getCase(fake({ mod_case: { data } }).client, key));
    };
    const risk = { ...check, reason: "risk" };
    expect(await lines("review", { at_risk: true, check: risk, hidden: true })).toEqual([
      line,
      HIDING,
    ]);
    expect(await lines("profile", { at_risk: true, check: null, open_parts: ["bio"] })).toEqual([
      line,
      "An automatic check is still open on their bio, but it isn't hidden.",
    ]);
    expect(await lines("review", { check, hidden: true })).toEqual([HIDING]);
  });

  it.each([
    ["check:7", "needs_staff", "harassment", "check"],
    ["check:7", "needs_staff", null, "check"],
    ["check:7", "needs_staff", "risk", "risk"],
    ["check:7", "rejected", "harassment", "removed"],
    // Reported by people: staff keep every button, also when the post's own check says someone is at risk.
    ["review:5", "needs_staff", "risk", "report"],
  ])("%s with a %s check for %s gets the %s buttons", async (key, state, reason, buttons) => {
    const data = {
      ...base,
      target: { case_key: key, kind: "review", id: "5" },
      current_content: { text: "x" },
      check: { ...check, status: state, reason },
    };
    expect(caseButtons(await getCase(fake({ mod_case: { data } }).client, key))).toBe(buttons);
  });

  describe("a decision the database refused", () => {
    const data = {
      ...base,
      target: { case_key: "check:7", kind: "review", id: "7" },
      current_content: { text: "x" },
      check,
    };
    const after = (reply: Reply, was = check) =>
      caseAfterRefusal(fake({ mod_case: reply }).client, "check:7", was);
    it("shows the new words when they changed", async () => {
      const found = await after({ data }, { ...check, version: 2 });
      expect(found).toMatchObject({ gone: false, message: CHECK_CHANGED_COPY });
      expect(found.latest?.check?.version).toBe(3);
    });
    it("says so when the words already have a strike", async () => {
      const removed = { ...check, status: "rejected" };
      const found = await after({ data: { ...data, check: removed } }, removed);
      expect(found).toEqual({ latest: null, gone: true, message: CHECK_STRUCK_COPY });
    });
    it("says it was handled only when the case is really gone", async () => {
      const gone = { error: { message: "case_not_found" } };
      expect(await after(gone)).toEqual({ latest: null, gone: true, message: CHECK_GONE_COPY });
      const offline = await after({ error: { message: "TypeError: Failed to fetch" } });
      expect(offline).toEqual({ latest: null, gone: false, message: STAFF_FAILED });
    });
  });
  it("names the checks' own reasons", () => {
    expect(checkReasonLabel("risk")).toBe("Someone may be at risk");
    expect(checkReasonLabel("spam")).toBe("Spam or self-promotion");
  });
});

describe("unusual ratings", () => {
  const client = (reply: { data?: unknown; error?: unknown }) => {
    const rpc = vi.fn(async () => ({ data: null, error: null, ...reply }));
    return { client: { rpc } as unknown as ScreenbuffClient, rpc };
  };
  const stats = {
    ratings: 41,
    low: 36,
    high: 2,
    from_new: 30,
    usual_per_day: 1.5,
    low_max: 1,
    high_min: 4.5,
  };
  const ratings = {
    title_name: "Heat",
    year: 1995,
    window_start: "2026-12-20T20:10:00Z",
    window_end: "2026-12-21T20:10:00Z",
    stats,
    left_out: 31,
  };
  const load = (over: object = {}) =>
    getRatingsCase(client({ data: { ratings: { ...ratings, ...over } } }).client, "ratings:3");

  it("lists the case without a person", async () => {
    const row = {
      case_key: "ratings:3",
      target_kind: "ratings",
      target_user_id: null,
      username: null,
      top_reason: "unusual_ratings",
      preview: "Heat (1995)",
    };
    const [found] = await getQueue(client({ data: [row] }).client);
    expect(found).toMatchObject({ automatic: true, authorId: null, authorUsername: null });
    expect(REASON_LABELS[found!.topReason]).toBe("Unusual ratings");
    expect(isRatingsCase(found!.key)).toBe(true);
    expect(isRatingsCase("review:3")).toBe(false);
  });

  it("tells staff the numbers in plain words", async () => {
    const found = await load();
    expect(found).toMatchObject({ id: 3, title: "Heat (1995)" });
    expect(ratingsCaseLines(found)).toEqual([
      "41 people rated it in that time. It usually gets about 1.5 ratings a day.",
      "36 of them (88%) gave 1 star or less.",
      "30 of them (73%) have new accounts.",
      "Until you decide, the 31 ratings from new accounts don't count toward the score. Nobody who rated it is told.",
    ]);
  });
  it("names the end the ratings are at, and a title with no history", async () => {
    const lines = ratingsCaseLines(
      await load({ stats: { ...stats, low: 1, high: 40, usual_per_day: 0 }, left_out: 1 }),
    );
    expect(lines[0]).toBe("41 people rated it in that time. It had almost no ratings before.");
    expect(lines[1]).toBe("40 of them (98%) gave 4.5 stars or more.");
    expect(lines[3]).toContain("the 1 rating from new accounts doesn't count");
  });
  it("says when they were imported, and that they count until staff decide", async () => {
    const lines = ratingsCaseLines(await load({ stats: { ...stats, imported: true } }));
    expect(lines).toEqual([
      "41 people imported a rating for it in that time. It usually gets about 1.5 imported ratings a day.",
      "36 of them (88%) gave 1 star or less.",
      "30 of them (73%) have new accounts.",
      "They all count toward the score for now. If you keep them out, the 31 imported ratings from new accounts stop counting. Nobody who rated it is told.",
    ]);
    const one = await load({ stats: { ...stats, usual_per_day: 0, imported: true }, left_out: 1 });
    expect(ratingsCaseLines(one)[0]).toContain("It had almost no imported ratings before.");
    expect(ratingsCaseLines(one)[3]).toContain(
      "the 1 imported rating from new accounts stops counting",
    );
  });
  it("leaves out a missing year, and gives the window in the reader's own time", async () => {
    const found = await load({ year: null });
    expect(found.title).toBe("Heat");
    expect(ratingsWindowLine(found)).toMatch(
      /^From Dec 2\d, \d+:10\s[AP]M to Dec 2\d, \d+:10\s[AP]M\.$/,
    );
  });

  it("sends the decision", async () => {
    for (const count of [true, false]) {
      const { client: c, rpc } = client({});
      await decideRatings(c, 3, count);
      expect(rpc).toHaveBeenCalledWith("mod_ratings_decide", { p_id: 3, p_count: count });
    }
  });
  it("tells a case someone else decided from a failure", async () => {
    const gone = client({ error: { message: "case_not_found" } }).client;
    await expect(decideRatings(gone, 3, true)).rejects.toBeInstanceOf(CheckChangedError);
    const broken = client({ error: { message: "boom" } }).client;
    await expect(decideRatings(broken, 3, true)).rejects.not.toBeInstanceOf(CheckChangedError);
  });

  it("names the title in recent actions, and the person in the others", async () => {
    const rows = [
      { action: "count_ratings", username: null, target_kind: "ratings", preview: "Heat (1995)" },
      { action: "undo", username: null, target_kind: "ratings", preview: "Heat (1995)" },
      { action: "remove", username: "ann", target_kind: "list_note", preview: "Buy now" },
      { action: "warn", username: null, target_kind: null, preview: null },
    ];
    const recent = await getRecent(client({ data: rows }).client);
    expect(recent.map(recentActionText)).toEqual([
      {
        heading: "Counted the ratings: Heat (1995)",
        preview: null,
        undo: "Undo counted the ratings for Heat (1995)",
      },
      { heading: "Undid an action: Heat (1995)", preview: null, undo: null },
      { heading: "Removed @ann (list note)", preview: "Buy now", undo: "Undo removed for @ann" },
      { heading: "Warned @unknown", preview: null, undo: "Undo warned for @unknown" },
    ]);
  });
});

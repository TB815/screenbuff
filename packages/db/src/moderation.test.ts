import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  caseAfterRefusal,
  caseContentLines,
  caseKindLabel,
  CHECK_CHANGED_COPY,
  CHECK_GONE_COPY,
  CHECK_STRUCK_COPY,
  CheckChangedError,
  checkReasonLabel,
  checksUsageLine,
  decideCheck,
  claudeNoteLine,
  getCase,
  getChecksStatus,
  getQueue,
  getRecent,
  hiddenByCheckLines,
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

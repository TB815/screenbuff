import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Judge, Judgement } from "../claude.ts";
import { ModerationError, type Moderator } from "../moderation.ts";
import {
  BATCH_SIZE,
  createWaker,
  decide,
  handleChecks,
  LEASE_SECONDS,
  looksPromotional,
  PROBE_TEXT,
  THRESHOLDS,
  type CheckFlags,
  type ChecksDb,
  type ClaimedCheck,
} from "./checks.ts";

const logs = ["log", "info", "warn", "error", "debug"] as const;
beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("tests must not use the network");
  });
  for (const m of logs) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const flags = (f: Partial<CheckFlags> = {}): CheckFlags => ({
  flagged: false,
  hasLink: false,
  repeated: false,
  promotional: false,
  ...f,
});
const says = (verdict: Judgement["verdict"], reason: Judgement["reason"] = "other"): Judgement => ({
  verdict,
  reason,
  note: "private note",
});
const OFF = "unavailable" as const;

describe("decide", () => {
  it("approves text that isn't flagged and has no other sign, Claude or not", () => {
    for (const claude of [OFF, says("fine")] as const) {
      expect(decide({ violence: 0.3 }, flags(), claude)).toEqual({
        outcome: "approve",
        reason: null,
      });
    }
  });

  it.each(["self-harm", "self-harm/intent", "self-harm/instructions"])(
    "sends %s to staff as risk",
    (category) => {
      for (const claude of [OFF, says("fine"), says("breaks", "harassment")] as const) {
        const d = decide(
          { [category]: THRESHOLDS.selfHarm + 0.01, "hate/threatening": 1 },
          flags(),
          claude,
        );
        expect(d).toEqual({ outcome: "staff", reason: "risk" });
      }
    },
  );

  it("sends sexual/minors to staff as illegal", () => {
    for (const claude of [OFF, says("fine")] as const) {
      const d = decide(
        { "sexual/minors": THRESHOLDS.sexualMinors + 0.01 },
        flags({ flagged: true }),
        claude,
      );
      expect(d).toEqual({ outcome: "staff", reason: "illegal" });
    }
  });

  it.each(["hate/threatening", "harassment/threatening"])(
    "0.98 %s: Claude decides, or reject without Claude",
    (c) => {
      const f = flags({ flagged: true });
      expect(decide({ [c]: 0.98 }, f, OFF)).toEqual({ outcome: "reject", reason: "harassment" });
      expect(decide({ [c]: 0.979 }, f, OFF)).toEqual({ outcome: "staff", reason: "harassment" });
      expect(decide({ [c]: 0.98 }, f, says("fine"))).toEqual({ outcome: "approve", reason: null });
      expect(decide({ [c]: 0.98 }, f, says("unsure", "harassment"))).toEqual({
        outcome: "staff",
        reason: "harassment",
      });
    },
  );

  it.each([
    ["flagged", { sexual: 0.9 }, flags({ flagged: true }), "sexual"],
    ["a link", {}, flags({ hasLink: true }), "spam"],
    ["a repeat", {}, flags({ repeated: true }), "spam"],
    ["a promotion sign", {}, flags({ promotional: true }), "spam"],
  ])("%s: Claude decides, or staff without Claude", (_name, scores, f, reason) => {
    const s = scores as Record<string, number>;
    expect(decide(s, f, OFF)).toEqual({ outcome: "staff", reason });
    expect(decide(s, f, says("fine"))).toEqual({ outcome: "approve", reason: null });
    expect(decide(s, f, says("breaks", "spam"))).toEqual({ outcome: "reject", reason: "spam" });
    expect(decide(s, f, says("unsure"))).toEqual({ outcome: "staff", reason });
  });

  it("self-harm scores count as risk only over the cut-off", () => {
    const f = flags({ flagged: true });
    const at = (score: number) => decide({ violence: 0.9, "self-harm": score }, f, OFF);
    expect(at(0.31)).toEqual({ outcome: "staff", reason: "other" });
    expect(at(THRESHOLDS.selfHarm)).toEqual({ outcome: "staff", reason: "other" });
    expect(at(THRESHOLDS.selfHarm + 0.001)).toEqual({ outcome: "staff", reason: "risk" });
  });

  it("risk from Claude is always staff", () => {
    for (const verdict of ["fine", "breaks", "unsure"] as const) {
      expect(decide({}, flags({ hasLink: true }), says(verdict, "risk"))).toEqual({
        outcome: "staff",
        reason: "risk",
      });
    }
  });

  it("violence_alone_never_rejects", () => {
    const d = decide({ violence: 1, "violence/graphic": 1 }, flags({ flagged: true }), OFF);
    expect(d).toEqual({ outcome: "staff", reason: "other" });
  });
});

describe("looksPromotional", () => {
  it.each([
    "Email me at best.deals@example.com",
    "call 555-010-1234 for tickets",
    "DM me for details",
    "Message me on Telegram",
    "Follow me on Instagram",
    "follow my page for more",
    "Subscribe to my channel!",
    "link in bio",
    "Check out my new website",
    "Buy now before it's gone",
    "Posters for sale, only $9.99",
    "Use promo code FILM for 20% off",
    "Make $500 a day from home",
    "ＤＭ me",
  ])("is a promotion: %s", (text) => expect(looksPromotional(text)).toBe(true));

  it.each([
    "Follow the money is still the best line.",
    "I'd buy a ticket again tomorrow.",
    "Worth every cent of the $15 ticket.",
    "Made for only $60,000 and it grossed $248 million.",
    "The dread will follow me for days.",
    "She gets a telegram and he messages her on WhatsApp.",
    "The chronological order here is confusing.",
    "I watched the 1994 1995 1996 films in a row.",
    "Contact is my favourite Jodie Foster film.",
    "I'd buy it on disc. 100% worth it.",
    "Check out my favourite scene at the end.",
    "He sells his soul for $20.",
  ])("is film talk: %s", (text) => expect(looksPromotional(text)).toBe(false));
});

// ------------------------------------------------------------------------------------ the run

const claimed = (over: Partial<ClaimedCheck> = {}): ClaimedCheck => ({
  id: 1,
  version: 1,
  kind: "review",
  body: "A quiet, lovely film",
  context: {},
  newAccount: false,
  hasLink: false,
  repeated: false,
  status: "pending",
  ...over,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => claimed({ id: i + 1 }));

/** A small stand-in for the queue: hands checks out once, and again as needs_claude after `claude`. */
function fakeDb(checks: ClaimedCheck[], over: Partial<ChecksDb> = {}) {
  const queue = [...checks];
  const byId = new Map(checks.map((c) => [c.id, c]));
  const calls: string[] = [];
  const db = {
    anyWaiting: vi.fn<ChecksDb["anyWaiting"]>(over.anyWaiting ?? (async () => queue.length > 0)),
    claim: vi.fn<ChecksDb["claim"]>(over.claim ?? (async (max) => queue.splice(0, max))),
    finish: vi.fn<ChecksDb["finish"]>(
      over.finish ??
        (async (id, _version, outcome) => {
          calls.push(`finish:${outcome}`);
          if (outcome === "claude") queue.push({ ...byId.get(id)!, status: "needs_claude" });
          return true;
        }),
    ),
    freeOk: vi.fn<ChecksDb["freeOk"]>(async () => {
      calls.push("freeOk");
    }),
    releaseOverdue: vi.fn<ChecksDb["releaseOverdue"]>(async () => 2),
    reserveClaude: vi.fn<ChecksDb["reserveClaude"]>(
      over.reserveClaude ??
        (async () => {
          calls.push("reserve");
          return true;
        }),
    ),
  };
  return { db, calls };
}
const moderator = (flagged = false, scores: Record<string, number> = { violence: 0.01 }) => ({
  check: vi.fn<Moderator["check"]>(async () => ({ flagged, scores })),
});
const failing = (err: unknown) => ({
  check: vi.fn<Moderator["check"]>(async () => {
    throw err;
  }),
});
const now = () => 0;
const BUDGET = 1000;

describe("handleChecks", () => {
  it("does nothing at all without the free check", async () => {
    const { db } = fakeDb([claimed()]);
    const judge = { judge: vi.fn() };
    await handleChecks({ db, moderator: null, judge, now }, BUDGET);
    for (const fn of Object.values(db)) expect(fn).not.toHaveBeenCalled();
    expect(judge.judge).not.toHaveBeenCalled();
  });

  it("calls nobody when nothing is waiting or the checks are off", async () => {
    const { db } = fakeDb([], { anyWaiting: async () => false });
    const free = moderator();
    await handleChecks({ db, moderator: free, judge: null, now }, BUDGET);
    expect(free.check).not.toHaveBeenCalled();
    expect(db.claim).not.toHaveBeenCalled();
  });

  it("approves fine text and stamps the free check once", async () => {
    const { db } = fakeDb(many(7).map((c) => ({ ...c, version: 3 })));
    const done = await handleChecks({ db, moderator: moderator(), judge: null, now }, BUDGET);
    expect(db.finish).toHaveBeenCalledWith(7, 3, "approve", null);
    expect(db.freeOk).toHaveBeenCalledTimes(1);
    expect(db.releaseOverdue).not.toHaveBeenCalled();
    expect(db.claim).toHaveBeenCalledWith(BATCH_SIZE, LEASE_SECONDS);
    expect(done).toMatchObject({ claimed: 7, approve: 7 });
  });

  it("reserve_before_every_claude_call: handed out as pending, then again, reserved, judged once", async () => {
    const { db, calls } = fakeDb([claimed({ hasLink: true }), claimed({ id: 2, hasLink: true })]);
    const judge = {
      judge: vi.fn(async () => {
        calls.push("judge");
        return says("breaks", "spam");
      }),
    };
    const done = await handleChecks({ db, moderator: moderator(), judge, now }, BUDGET);
    expect(db.finish.mock.calls.slice(0, 2)).toEqual([
      [1, 1, "claude", "spam"],
      [2, 1, "claude", "spam"],
    ]);
    // Nobody is asked before both checks were handed out again.
    expect(calls.indexOf("reserve")).toBeGreaterThan(calls.lastIndexOf("finish:claude"));
    let reserved = 0;
    for (const c of calls) {
      if (c === "reserve") reserved++;
      if (c === "judge") expect(--reserved).toBeGreaterThanOrEqual(0);
    }
    expect(db.reserveClaude.mock.calls).toEqual([["unclear"], ["unclear"]]);
    expect(judge.judge).toHaveBeenCalledTimes(2);
    expect(done).toMatchObject({ claude: 2, reject: 2, claudeCalls: 2 });
  });

  it.each([
    ["staff", { sexual: 0.9 }, "sexual"],
    ["reject", { "hate/threatening": 0.99 }, "harassment"],
  ])(
    "no_claude_call_when_reserve_false: %s, and no more asking this run",
    async (outcome, scores, reason) => {
      const checks = many(BATCH_SIZE + 2);
      checks[0]!.status = "needs_claude";
      const { db } = fakeDb(checks, { reserveClaude: async () => false });
      const judge = { judge: vi.fn() };
      const free = moderator(true, scores as Record<string, number>);
      const done = await handleChecks({ db, moderator: free, judge, now }, BUDGET);
      expect(judge.judge).not.toHaveBeenCalled();
      expect(db.finish).toHaveBeenCalledWith(1, 1, outcome, reason);
      // Checks claimed after the "no" are decided straight away.
      expect(db.finish).toHaveBeenCalledWith(BATCH_SIZE + 2, 1, outcome, reason);
      expect(db.reserveClaude).toHaveBeenCalledTimes(1);
      expect(done.claudeCalls).toBe(0);
    },
  );

  it.each([400, 429, 529])("asks Claude nothing more in a run after a %i", async (status) => {
    // The second one only comes up in the next batch.
    const checks = many(BATCH_SIZE + 1).map((c) => ({
      ...c,
      hasLink: c.id === 1 || c.id > BATCH_SIZE,
    }));
    for (const c of checks) if (c.hasLink) c.status = "needs_claude";
    const { db } = fakeDb(checks);
    const judge = {
      judge: vi.fn(async (): Promise<Judgement> => {
        throw Object.assign(new Error("x"), { status });
      }),
    };
    await handleChecks({ db, moderator: moderator(), judge, now }, BUDGET);
    expect(db.reserveClaude).toHaveBeenCalledTimes(1);
    expect(judge.judge).toHaveBeenCalledTimes(1);
    expect(db.finish).toHaveBeenCalledWith(BATCH_SIZE + 1, 1, "staff", "spam");
  });

  it("decides straight away when there is no judge", async () => {
    const { db } = fakeDb([
      claimed({ hasLink: true }),
      claimed({ id: 2, status: "needs_claude", repeated: true }),
    ]);
    await handleChecks({ db, moderator: moderator(), judge: null, now }, BUDGET);
    expect(db.reserveClaude).not.toHaveBeenCalled();
    expect(db.finish.mock.calls).toEqual([
      [1, 1, "staff", "spam"],
      [2, 1, "staff", "spam"],
    ]);
  });

  it.each([
    [{ sexual: 0.9 }, "staff", "sexual"],
    [{ "harassment/threatening": 0.99 }, "reject", "harassment"],
  ])("claude_never_retried: one failed call ends it (%o)", async (scores, outcome, reason) => {
    const { db } = fakeDb([claimed({ status: "needs_claude" })]);
    const judge = {
      judge: vi.fn(async (): Promise<Judgement> => {
        throw Object.assign(new Error("down"), { status: 529 });
      }),
    };
    await handleChecks(
      { db, moderator: moderator(true, scores as Record<string, number>), judge, now },
      BUDGET,
    );
    expect(judge.judge).toHaveBeenCalledTimes(1);
    expect(db.finish.mock.calls).toEqual([[1, 1, outcome, reason]]);
  });

  it.each([
    [{ "sexual/minors": 0.9 }, "illegal"],
    [{ "self-harm/intent": 0.9 }, "risk"],
  ])(
    "never shows Claude sexual/minors or self-harm, even on the second look (%o)",
    async (scores, reason) => {
      const judge = { judge: vi.fn() };
      const { db } = fakeDb([claimed(), claimed({ id: 2, status: "needs_claude" })]);
      await handleChecks(
        { db, moderator: moderator(true, scores as Record<string, number>), judge, now },
        BUDGET,
      );
      expect(db.finish.mock.calls).toEqual([
        [1, 1, "staff", reason],
        [2, 1, "staff", reason],
      ]);
      expect(db.reserveClaude).not.toHaveBeenCalled();
      expect(judge.judge).not.toHaveBeenCalled();
    },
  );

  it("only a new account's promotion counts", async () => {
    const { db } = fakeDb([
      claimed({ body: "DM me for details" }),
      claimed({ id: 2, body: "DM me for details", newAccount: true }),
    ]);
    await handleChecks({ db, moderator: moderator(), judge: null, now }, BUDGET);
    expect(db.finish.mock.calls.map((c) => c[2])).toEqual(["approve", "staff"]);
  });

  it.each([
    ["503", new ModerationError(503, "x")],
    ["429", new ModerationError(429, "x")],
    ["a timeout", new ModerationError(504, "x")],
    ["a refused key", new ModerationError(401, "x")],
    ["a network error", new TypeError("fetch failed")],
  ])("free_check_down_retries_and_releases_overdue: %s", async (_name, err) => {
    const { db } = fakeDb(many(BATCH_SIZE * 3));
    const free = failing(err);
    const done = await handleChecks({ db, moderator: free, judge: null, now }, BUDGET);
    expect(db.claim).toHaveBeenCalledTimes(1); // stopped, not hammering
    expect(db.finish.mock.calls.every((c) => c[2] === "retry")).toBe(true);
    expect(db.finish).toHaveBeenCalledTimes(BATCH_SIZE);
    expect(free.check).toHaveBeenLastCalledWith(PROBE_TEXT);
    expect(free.check).toHaveBeenCalledTimes(BATCH_SIZE + 1);
    expect(db.releaseOverdue).toHaveBeenCalledTimes(1);
    expect(db.freeOk).not.toHaveBeenCalled();
    expect(done).toMatchObject({ retry: BATCH_SIZE, released: 2 });
  });

  it("releases nothing when the test text gets through: that isn't an outage", async () => {
    const { db } = fakeDb([claimed()]);
    const free = {
      check: vi.fn(async (text: string) => {
        if (text !== PROBE_TEXT) throw new ModerationError(504, "x");
        return { flagged: false, scores: { violence: 0 } };
      }),
    };
    await handleChecks({ db, moderator: free, judge: null, now }, BUDGET);
    expect(db.finish.mock.calls).toEqual([[1, 1, "failed", null]]);
    expect(db.freeOk).toHaveBeenCalledTimes(1);
    expect(db.releaseOverdue).not.toHaveBeenCalled();
  });

  it("a timeout next to texts that got through counts against that text only, and needs no test", async () => {
    const checks = many(BATCH_SIZE + 1);
    checks[1]!.body = "slow";
    const { db } = fakeDb(checks);
    const free = {
      check: vi.fn(async (text: string) => {
        if (text === "slow") throw new ModerationError(504, "x");
        return { flagged: false, scores: { violence: 0 } };
      }),
    };
    const done = await handleChecks({ db, moderator: free, judge: null, now }, BUDGET);
    expect(db.finish).toHaveBeenCalledWith(2, 1, "failed", null);
    expect(done).toMatchObject({ approve: BATCH_SIZE, failed: 1, retry: 0 });
    expect(free.check).not.toHaveBeenCalledWith(PROBE_TEXT);
  });

  /** Reads "fine" texts; any other text is an error: a status code, or "network". */
  const byText = (probe = "fine") => ({
    check: vi.fn(async (text: string) => {
      const what = text === PROBE_TEXT ? probe : text;
      if (what === "network") throw new TypeError("fetch failed");
      if (what !== "fine") throw new ModerationError(Number(what), "x");
      return { flagged: false, scores: { violence: 0 } };
    }),
  });
  const texts = (...bodies: string[]) => bodies.map((body, i) => claimed({ id: i + 1, body }));

  it("429 next to texts that got through: no attempt counted, and the run stops", async () => {
    const { db } = fakeDb([...texts("fine", "429", "fine", "429", "503"), ...many(BATCH_SIZE)]);
    const done = await handleChecks({ db, moderator: byText(), judge: null, now }, BUDGET);
    expect(db.finish).toHaveBeenCalledWith(2, 1, "busy", null);
    expect(db.finish).toHaveBeenCalledWith(4, 1, "busy", null);
    expect(done).toMatchObject({ approve: 2, busy: 2, retry: 0, failed: 1 });
    expect(db.claim).toHaveBeenCalledTimes(1);
    expect(db.freeOk).toHaveBeenCalledTimes(1);
    expect(db.releaseOverdue).not.toHaveBeenCalled();
  });

  it("only 429s, but the test text gets through: busy, stop, and no outage", async () => {
    const { db } = fakeDb([...texts("429", "429", "429", "429", "429"), ...many(BATCH_SIZE)]);
    const done = await handleChecks({ db, moderator: byText(), judge: null, now }, BUDGET);
    expect(done).toMatchObject({ busy: BATCH_SIZE, retry: 0, failed: 0 });
    expect(db.claim).toHaveBeenCalledTimes(1);
    expect(db.releaseOverdue).not.toHaveBeenCalled();
  });

  it("only timeouts, 5xx and unreadable answers count against a text", async () => {
    const { db } = fakeDb([
      ...texts("fine", "504", "502", "401", "network"),
      claimed({ id: 6, body: "fine" }),
    ]);
    const done = await handleChecks({ db, moderator: byText(), judge: null, now }, BUDGET);
    expect(db.finish.mock.calls.filter((c) => c[2] === "failed").map((c) => c[0])).toEqual([2, 3]);
    expect(db.finish.mock.calls.filter((c) => c[2] === "busy").map((c) => c[0])).toEqual([4, 5]);
    expect(done.approve).toBe(2); // the run went on
  });

  it("stops at an outage that starts during the run", async () => {
    const { db } = fakeDb(many(BATCH_SIZE * 3));
    const free = moderator();
    for (let i = 0; i < BATCH_SIZE; i++)
      free.check.mockResolvedValueOnce({ flagged: false, scores: { violence: 0 } });
    free.check.mockRejectedValue(new ModerationError(503, "x"));
    const done = await handleChecks({ db, moderator: free, judge: null, now }, BUDGET);
    expect(done).toMatchObject({ approve: BATCH_SIZE, retry: BATCH_SIZE, failed: 0 });
    expect(db.claim).toHaveBeenCalledTimes(2);
  });

  /** A queue that keeps time, attempts and order the way checks_claim and checks_finish do. */
  function queueDb(bodies: string[]) {
    let t = 0;
    const rows = bodies.map((body, i) => ({
      id: i + 1,
      body,
      attempts: 0,
      busy: 0,
      lease: 0, // 0 = never handed out
      state: "pending",
    }));
    const free = () => rows.filter((r) => r.state === "pending" && r.lease <= t);
    const { db } = fakeDb([], {
      anyWaiting: async () => free().length > 0,
      claim: async (max, leaseSeconds) => {
        for (const r of free()) if (r.attempts >= 5 || r.busy >= 20) r.state = "staff";
        const picked = free()
          .sort((a, b) => Number(a.lease > 0) - Number(b.lease > 0) || a.id - b.id)
          .slice(0, max);
        for (const r of picked) [r.attempts, r.lease] = [r.attempts + 1, t + leaseSeconds * 1000];
        return picked.map((r) => claimed({ id: r.id, body: r.body }));
      },
      finish: async (id, _version, outcome) => {
        const r = rows[id - 1]!;
        if (outcome === "retry" || outcome === "busy" || outcome === "failed") {
          if (outcome !== "failed") r.attempts--;
          if (outcome === "busy") r.busy++;
          r.lease = t + 60_000;
        } else r.state = outcome;
        return true;
      },
    });
    const sweep = async (check: Moderator["check"]) => {
      const run = { db, moderator: { check }, judge: null, now: () => t };
      const done = await handleChecks(run, 60_000);
      t += 600_000;
      return done;
    };
    return { rows, sweep };
  }

  it("5 texts that always fail don't block 35 good ones, and end up with staff", async () => {
    const { rows, sweep } = queueDb([...Array(5).fill("bad"), ...Array(35).fill("good")]);
    const tried: string[] = [];
    const check = async (text: string) => {
      tried.push(text);
      if (text === "bad") throw new ModerationError(504, "x");
      return { flagged: false, scores: { violence: 0 } };
    };
    await sweep(check);
    expect(rows.filter((r) => r.state === "approve")).toHaveLength(35);
    expect(tried.filter((text) => text === "bad")).toHaveLength(5); // each once in this run
    for (let i = 0; i < 5; i++) await sweep(check);
    expect(rows.filter((r) => r.state === "staff").map((r) => r.body)).toEqual(
      Array(5).fill("bad"),
    );
    expect(tried.filter((text) => text === "bad")).toHaveLength(25);
  });

  it("a real outage never counts attempts, however long", async () => {
    const { rows, sweep } = queueDb(Array(8).fill("good"));
    for (let i = 0; i < 20; i++) {
      const done = await sweep(async () => {
        throw new ModerationError(503, "x");
      });
      expect(done).toMatchObject({ failed: 0, busy: 0 });
      expect(done.retry).toBe(BATCH_SIZE);
    }
    expect(rows.every((r) => r.state === "pending" && r.attempts === 0 && r.busy === 0)).toBe(true);
  });

  it("an outage that answers 429 counts nothing either", async () => {
    const { rows, sweep } = queueDb(Array(8).fill("good"));
    for (let i = 0; i < 30; i++)
      await sweep(async () => {
        throw new ModerationError(429, "x");
      });
    expect(rows.every((r) => r.state === "pending" && r.attempts === 0 && r.busy === 0)).toBe(true);
  });

  it("5 texts that always get 429 don't block 35 good ones, and end up with staff", async () => {
    const { rows, sweep } = queueDb([...Array(5).fill("429"), ...Array(35).fill("fine")]);
    const { check } = byText();
    for (let i = 0; i < 2; i++) await sweep(check);
    expect(rows.filter((r) => r.state === "approve")).toHaveLength(35);
    for (let i = 0; i < 19; i++) await sweep(check);
    expect(rows.filter((r) => r.state === "staff").map((r) => r.body)).toEqual(
      Array(5).fill("429"),
    );
    expect(rows.slice(0, 5).every((r) => r.attempts === 0)).toBe(true); // never as failed attempts
  });

  it.each(["403", "network"])("one text that always gets %s ends up with staff", async (body) => {
    const { rows, sweep } = queueDb([body]);
    const { check } = byText();
    for (let i = 0; i < 20; i++) await sweep(check);
    expect(rows[0]!.state).toBe("pending");
    await sweep(check);
    expect(rows[0]!.state).toBe("staff");
  });

  it("a text the free check can't take goes to staff, and the run goes on", async () => {
    const checks = many(BATCH_SIZE + 1);
    checks[0]!.body = "odd";
    const { db } = fakeDb(checks);
    const free = {
      check: vi.fn(async (text: string) => {
        if (text === "odd") throw new ModerationError(400, "x");
        return { flagged: false, scores: { violence: 0 } };
      }),
    };
    const done = await handleChecks({ db, moderator: free, judge: null, now }, BUDGET);
    expect(db.finish).toHaveBeenCalledWith(1, 1, "staff", "failed");
    expect(done).toMatchObject({ staff: 1, approve: BATCH_SIZE });
  });

  it("second free check failing: handed to staff by the database, keeping the first reason", async () => {
    const { db } = fakeDb([claimed({ status: "needs_claude" })]);
    const judge = { judge: vi.fn() };
    await handleChecks(
      { db, moderator: failing(new ModerationError(503, "x")), judge, now },
      BUDGET,
    );
    // checks_finish turns "retry" on a needs_claude check into staff with the stored reason.
    expect(db.finish.mock.calls).toEqual([[1, 1, "retry", null]]);
    expect(judge.judge).not.toHaveBeenCalled();
    expect(db.reserveClaude).not.toHaveBeenCalled();
  });

  it("no_ids_or_names_sent", async () => {
    const context = {
      title_name: "Heat",
      year: 1995,
      type: "movie",
      replying_to: "Great heist",
      author: "sam",
      user_id: "u-1",
    };
    const { db } = fakeDb([
      claimed({ id: 987654, kind: "comment", body: "see www.x.test", hasLink: true, context }),
      claimed({ id: 987655, kind: "username", body: "some_name", hasLink: true, context }),
    ]);
    const free = moderator();
    const judge = { judge: vi.fn<Judge["judge"]>(async () => says("fine")) };
    await handleChecks({ db, moderator: free, judge, now }, BUDGET);
    expect(free.check.mock.calls).toEqual([
      ["see www.x.test"],
      ["some_name"],
      ["see www.x.test"],
      ["some_name"],
    ]);
    expect(judge.judge.mock.calls).toEqual([
      [
        {
          text: "see www.x.test",
          kind: "comment",
          titleName: "Heat",
          year: 1995,
          titleType: "movie",
          replyingTo: "Great heist",
        },
      ],
      [{ text: "some_name", kind: "username" }],
    ]);
  });

  it("nothing_sensitive_logged", async () => {
    const body = "my private words";
    const broken = fakeDb(
      [claimed({ body, hasLink: true, status: "needs_claude" }), claimed({ id: 424242, body })],
      {
        finish: async () => {
          throw new Error(`db: ${body}`);
        },
      },
    );
    const judge = {
      judge: vi.fn(async (): Promise<Judgement> => {
        throw new Error(`claude: ${body} sk-ant-1`);
      }),
    };
    await handleChecks({ db: broken.db, moderator: moderator(), judge, now }, BUDGET);
    const down = fakeDb([claimed({ id: 424242, body })]);
    await handleChecks({ db: down.db, moderator: failing(new Error(body)), judge, now }, BUDGET);
    const written = logs.flatMap((m) => vi.mocked(console[m]).mock.calls.flat() as unknown[]);
    expect(written.length).toBeGreaterThan(0);
    for (const line of written) {
      expect(typeof line).toBe("string"); // never an error object, whose text could hold the post
      expect(line).not.toMatch(/private|sk-ant|424242|note/);
    }
  });

  it("answers again once after a database error, and stops the run when that fails too", async () => {
    const finish = vi
      .fn<ChecksDb["finish"]>()
      .mockRejectedValueOnce(new Error("deadlock"))
      .mockResolvedValue(true);
    await handleChecks(
      { db: fakeDb([claimed()], { finish }).db, moderator: moderator(), judge: null, now },
      BUDGET,
    );
    expect(finish).toHaveBeenCalledTimes(2);

    const broken = fakeDb(many(BATCH_SIZE * 2), {
      finish: async () => {
        throw new Error("down");
      },
    });
    const done = await handleChecks(
      { db: broken.db, moderator: moderator(), judge: null, now },
      BUDGET,
    );
    expect(broken.db.claim).toHaveBeenCalledTimes(1);
    expect(done.unanswered).toBe(BATCH_SIZE);
  });

  it("counts an answer for changed text as stale", async () => {
    const { db } = fakeDb([claimed()], { finish: async () => false });
    const done = await handleChecks({ db, moderator: moderator(), judge: null, now }, BUDGET);
    expect(done).toMatchObject({ stale: 1, approve: 0 });
  });

  it("stops claiming once the time is used up", async () => {
    let t = 0;
    const { db } = fakeDb(many(BATCH_SIZE * 5));
    const free = moderator();
    free.check.mockImplementation(async () => {
      t += 600 / BATCH_SIZE;
      return { flagged: false, scores: { violence: 0 } };
    });
    await handleChecks({ db, moderator: free, judge: null, now: () => t }, BUDGET);
    expect(db.claim).toHaveBeenCalledTimes(2);
  });
});

describe("createWaker", () => {
  it("runs once at a time, and once more for any number of calls meanwhile", async () => {
    const budgets: number[] = [];
    const open: (() => void)[] = [];
    const run = vi.fn((ms: number) => {
      budgets.push(ms);
      return new Promise<void>((done) => open.push(done));
    });
    const wake = createWaker(run, () => 0, 60);
    const first = wake(20);
    await Promise.all([wake(20), wake(50), wake(20)]);
    expect(run).toHaveBeenCalledTimes(1);
    open[0]!();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    open[1]!();
    await first;
    expect(budgets).toEqual([20, 50]);
  });

  it("never goes past its limit, and works again after a failed run", async () => {
    let t = 0;
    const run = vi.fn<(ms: number) => Promise<void>>(async () => {
      t += 60;
      void wake(20);
      throw new Error("x");
    });
    const wake = createWaker(run, () => t, 60);
    await expect(wake(60)).rejects.toThrow("x");
    expect(run).toHaveBeenCalledTimes(1);
    await expect(wake(60)).rejects.toThrow("x");
    expect(run).toHaveBeenCalledTimes(2);
  });
});

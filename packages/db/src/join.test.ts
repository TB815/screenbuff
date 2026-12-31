import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import { JOIN_PAUSE_MS, joinPaused, joinScreenbuff, needsToAgree } from "./join";
import { getLegalPage, listLegalPages } from "./legal";
import { safetyErrorCopy, safetyErrorFrom } from "./safety";

const birth = { month: 3, year: 1990 };

/** Answers join_agree with each of these in turn; `cancel` is what ending the membership answers. */
function client(answers: string[], cancel: unknown = { data: { ok: true }, error: null }) {
  const rpc = vi.fn(async () => ({ data: answers.shift() ?? null, error: null }));
  const invoke = vi.fn(async () => cancel);
  return { client: { rpc, functions: { invoke } } as unknown as ScreenbuffClient, rpc, invoke };
}

describe("joinScreenbuff", () => {
  it("sends the answers and says how it went", async () => {
    const db = client(["joined"]);
    expect(await joinScreenbuff(db.client, birth)).toBe("joined");
    expect(db.rpc).toHaveBeenCalledWith("join_agree", {
      p_month: 3,
      p_year: 1990,
      p_terms: true,
      p_checks: true,
    });
    expect(db.invoke).not.toHaveBeenCalled();
    expect(await joinScreenbuff(client(["too_young"]).client, birth)).toBe("too_young");
  });

  it("ends a membership first, then answers again", async () => {
    const db = client(["membership", "too_young"]);
    expect(await joinScreenbuff(db.client, birth)).toBe("too_young");
    expect(db.invoke).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledTimes(2);
  });

  it("fails when the membership can't be ended, or the answer is unknown", async () => {
    const db = client(["membership"], { data: null, error: new Error("down") });
    await expect(joinScreenbuff(db.client, birth)).rejects.toThrow();
    expect(db.rpc).toHaveBeenCalledTimes(1);
    await expect(
      joinScreenbuff(client(["membership", "membership"]).client, birth),
    ).rejects.toThrow();
  });
});

describe("needsToAgree", () => {
  const asking = (answer: object) =>
    needsToAgree({ rpc: async () => answer } as unknown as ScreenbuffClient);
  it("is the database's answer, and throws when there is none", async () => {
    expect(await asking({ data: true, error: null })).toBe(true);
    expect(await asking({ data: false, error: null })).toBe(false);
    await expect(asking({ data: null, error: new Error("down") })).rejects.toThrow("down");
  });
  it("is no while the database is older than the app and doesn't know the question", async () => {
    expect(await asking({ data: null, error: { code: "PGRST202", message: "not found" } })).toBe(
      false,
    );
  });
});

describe("joinPaused", () => {
  const now = 1_800_000_000_000;
  it("lasts a day from when it was saved", () => {
    expect(joinPaused(String(now), now)).toBe(true);
    expect(joinPaused(String(now - JOIN_PAUSE_MS + 1), now)).toBe(true);
    expect(joinPaused(String(now - JOIN_PAUSE_MS), now)).toBe(false);
  });
  it("is off for nothing, nonsense, or a time that hasn't come yet", () => {
    for (const saved of [null, "", "soon", String(now + 60_000)]) {
      expect(joinPaused(saved, now)).toBe(false);
    }
  });
});

describe("legal pages", () => {
  const rows = [
    { slug: "terms", version: 2, title: "Terms of Service" },
    { slug: "privacy", version: 1, title: "Privacy Policy" },
    { slug: "terms", version: 1, title: "Old terms" },
  ];
  it("lists the newest of each, in our order", async () => {
    const order = vi.fn(async () => ({ data: rows, error: null }));
    const list = await listLegalPages({
      from: () => ({ select: () => ({ order }) }),
    } as unknown as ScreenbuffClient);
    expect(order).toHaveBeenCalledWith("version", { ascending: false });
    expect(list).toEqual([
      { slug: "privacy", title: "Privacy Policy" },
      { slug: "terms", title: "Terms of Service" },
    ]);
  });
  it("doesn't ask for a page we don't have", async () => {
    const from = vi.fn();
    expect(await getLegalPage({ from } as unknown as ScreenbuffClient, "secrets")).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });
});

it("explains why someone who hasn't agreed can't post", () => {
  const error = safetyErrorFrom({ message: "agreement_required" });
  expect(error?.reason).toBe("agreement_required");
  expect(safetyErrorCopy(error)).toBe(
    "Our terms have changed. Reload Screenbuff to read and agree to them first.",
  );
});

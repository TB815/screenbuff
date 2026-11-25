import { describe, expect, it } from "vitest";
import { Top5Error, validateTop5 } from "./top5";

const pick = (episodeId: number, note: string | null = null) => ({ episodeId, note });

describe("validateTop5", () => {
  it("accepts up to five distinct episodes", () => {
    expect(validateTop5([])).toEqual({ ok: true });
    expect(validateTop5([pick(1), pick(2, "great"), pick(3), pick(4), pick(5)])).toEqual({
      ok: true,
    });
  });

  it("rejects more than five", () => {
    expect(validateTop5([1, 2, 3, 4, 5, 6].map((n) => pick(n)))).toEqual({
      ok: false,
      reason: "too_many",
    });
  });

  it("rejects a repeated episode", () => {
    expect(validateTop5([pick(1), pick(1)])).toEqual({ ok: false, reason: "duplicate" });
  });

  it("rejects a note over 140 characters, allows exactly 140", () => {
    expect(validateTop5([pick(1, "x".repeat(141))])).toEqual({
      ok: false,
      reason: "note_too_long",
    });
    expect(validateTop5([pick(1, "x".repeat(140))])).toEqual({ ok: true });
  });
});

describe("Top5Error", () => {
  it("carries its reason", () => {
    const e = new Top5Error("needs_review");
    expect(e.reason).toBe("needs_review");
    expect(e).toBeInstanceOf(Error);
  });
});

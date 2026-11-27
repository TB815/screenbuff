import { describe, expect, it } from "vitest";
import { listErrorCopy, ListError, moveEntry, validateListName } from "./lists";

describe("validateListName", () => {
  it("trims and accepts a normal name", () => {
    expect(validateListName("  Best of 2026 ")).toEqual({ ok: true, value: "Best of 2026" });
  });

  it("rejects an empty or blank name", () => {
    expect(validateListName("")).toEqual({ ok: false, reason: "empty" });
    expect(validateListName("  ")).toEqual({ ok: false, reason: "empty" });
  });

  it("allows 100 characters and rejects 101", () => {
    expect(validateListName("a".repeat(100)).ok).toBe(true);
    expect(validateListName("a".repeat(101))).toEqual({ ok: false, reason: "too_long" });
  });

  it("counts a character like an emoji once, as the database does", () => {
    expect(validateListName("🎬".repeat(100)).ok).toBe(true);
  });
});

describe("moveEntry", () => {
  it("moves an entry forward and backward", () => {
    expect(moveEntry([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveEntry([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
  });

  it("leaves the order alone for a no-op or out-of-range move, and never changes the input", () => {
    const ids = [1, 2, 3];
    expect(moveEntry(ids, 1, 1)).toEqual([1, 2, 3]);
    expect(moveEntry(ids, -1, 2)).toEqual([1, 2, 3]);
    expect(moveEntry(ids, 0, 3)).toEqual([1, 2, 3]);
    expect(moveEntry(ids, 0, 2)).not.toBe(ids);
    expect(ids).toEqual([1, 2, 3]);
  });
});

describe("ListError", () => {
  it("carries its reason", () => {
    const error = new ListError("not_a_friend");
    expect(error.reason).toBe("not_a_friend");
    expect(error.name).toBe("ListError");
  });
});

describe("listErrorCopy", () => {
  it("explains known reasons and falls back for anything else", () => {
    expect(listErrorCopy(new ListError("duplicate"))).toBe("That's already on this list.");
    expect(listErrorCopy(new ListError("full"))).toBe("A list can hold up to 500 titles.");
    expect(listErrorCopy(new Error("offline"))).toBe("Something went wrong. Try again.");
  });
});

import { describe, expect, it } from "vitest";
import { CommentError, commentErrorCopy, mentionsIn, validateComment } from "./comments";

describe("validateComment", () => {
  it("trims and accepts a normal comment", () => {
    expect(validateComment("  nice one ")).toEqual({ ok: true, value: "nice one" });
  });

  it("rejects an empty or blank comment", () => {
    expect(validateComment("")).toEqual({ ok: false, reason: "empty" });
    expect(validateComment(" \n ")).toEqual({ ok: false, reason: "empty" });
  });

  it("allows 1,000 characters and rejects 1,001", () => {
    expect(validateComment("a".repeat(1000)).ok).toBe(true);
    expect(validateComment("a".repeat(1001))).toEqual({ ok: false, reason: "too_long" });
  });
});

describe("mentionsIn", () => {
  it("finds distinct lowercase names and ignores short names and emails", () => {
    expect(mentionsIn("hi @Alice and @alice, @bo, email a@b.com")).toEqual(["alice"]);
  });

  it("finds a name at the very start, after punctuation, and before punctuation", () => {
    expect(mentionsIn("@alice")).toEqual(["alice"]);
    expect(mentionsIn("(@bob_1) and \"@carol.\"")).toEqual(["bob_1", "carol"]);
  });

  it("keeps the order each name first appears in", () => {
    expect(mentionsIn("@zed then @amy then @zed")).toEqual(["zed", "amy"]);
  });

  it("allows 3 to 20 characters, and a longer name mentions nobody", () => {
    expect(mentionsIn("@abc")).toEqual(["abc"]);
    expect(mentionsIn(`@${"a".repeat(20)}`)).toEqual(["a".repeat(20)]);
    expect(mentionsIn("@abcdefghijklmnopqrstuvwxyz")).toEqual([]);
    expect(mentionsIn(`@${"a".repeat(21)}`)).toEqual([]);
  });

  it("stops at the first 10 names", () => {
    const body = Array.from({ length: 12 }, (_, i) => `@user${String(i).padStart(2, "0")}`).join(" ");
    const found = mentionsIn(body);
    expect(found).toHaveLength(10);
    expect(found[9]).toBe("user09");
  });

  it("returns nothing for no mentions", () => {
    expect(mentionsIn("no mentions here")).toEqual([]);
  });
});

describe("commentErrorCopy", () => {
  it("explains known reasons, naming what was commented on", () => {
    expect(commentErrorCopy(new CommentError("forbidden"), { listId: 1 })).toBe(
      "You can't comment on this list.",
    );
    expect(commentErrorCopy(new CommentError("forbidden"), { logId: 1 })).toBe(
      "You can't comment on this review.",
    );
    expect(commentErrorCopy(new CommentError("too_long"), { listId: 1 })).toBe(
      "Keep comments to 1,000 characters.",
    );
    expect(commentErrorCopy(new Error("offline"), { listId: 1 })).toBe(
      "We couldn't post your comment. Try again.",
    );
  });
});

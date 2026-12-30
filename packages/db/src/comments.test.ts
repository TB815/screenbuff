import { describe, expect, it } from "vitest";
import { heldNotes } from "./checks";
import type { ScreenbuffClient } from "./client";
import {
  CommentError,
  commentErrorCopy,
  getComments,
  mentionsIn,
  validateComment,
} from "./comments";
import { CRISIS_LINE_COPY } from "./safety";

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
    expect(mentionsIn('(@bob_1) and "@carol."')).toEqual(["bob_1", "carol"]);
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
    const body = Array.from({ length: 12 }, (_, i) => `@user${String(i).padStart(2, "0")}`).join(
      " ",
    );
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

describe("getComments before the database update lands", () => {
  const author = { id: "a1", username: "ann" };
  // A stand-in for the query builder: every chained call returns itself, and awaiting it answers.
  function builder(result: unknown) {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "eq", "or"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: { owner: "o1" }, error: null });
    b.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return b;
  }
  function clientFor(selects: string[], first: unknown, retry: unknown) {
    return {
      auth: { getUser: async () => ({ data: { user: null }, error: null }) },
      from: (table: string) => {
        if (table !== "comments") return builder(null);
        const b = builder(null) as Record<string, unknown>;
        b.select = (columns: string) => {
          selects.push(columns);
          return builder(selects.length === 1 ? first : retry);
        };
        return b;
      },
    } as unknown as ScreenbuffClient;
  }

  it.each(["42703", "PGRST204"])("retries without the supporter column on %s", async (code) => {
    const selects: string[] = [];
    const client = clientFor(
      selects,
      { data: null, error: { code, message: "column missing" } },
      {
        data: [
          {
            id: 1,
            body: "hi",
            created_at: "2026-12-01T00:00:00Z",
            removed_at: "2026-12-02T00:00:00Z",
            author,
          },
        ],
        error: null,
      },
    );
    const rows = await getComments(client, { logId: 5 });
    expect(selects).toHaveLength(2);
    expect(selects[0]).toContain("supporter");
    expect(selects[1]).not.toContain("supporter");
    // The moderation columns are still asked for: a removed comment stays a notice.
    expect(selects[1]).toContain("removed_at");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ hidden: false, removed: true });
  });

  it("shows its author a comment a check removed as removed, and still says if they may be at risk", async () => {
    const at = "2026-12-01T00:00:00Z";
    const check = { kind: "comment", held_body: null, status: "rejected" };
    const comment = { id: 1, body: "hi", created_at: at, held_at: at, author };
    const read = async (needs_support: boolean) => {
      const data = [{ ...comment, held: [{ ...check, needs_support }] }];
      const [row] = await getComments(clientFor([], { data, error: null }, null), { logId: 5 });
      expect(row?.removed).toBe(true);
      return heldNotes(row?.held).lines;
    };
    expect(await read(false)).toEqual([]);
    expect(await read(true)).toEqual([CRISIS_LINE_COPY]);
  });

  it("still throws other errors", async () => {
    const client = clientFor([], { data: null, error: { code: "XX000", message: "boom" } }, null);
    await expect(getComments(client, { logId: 5 })).rejects.toMatchObject({ message: "boom" });
  });
});

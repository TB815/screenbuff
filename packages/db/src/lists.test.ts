import { describe, expect, it } from "vitest";
import type { ScreenbuffClient } from "./client";
import { HELD_NOTE_COPY } from "./checks";
import { CRISIS_LINE_COPY, SafetyError } from "./safety";
import {
  sharedListLabel,
  createListWithTitle,
  listErrorCopy,
  ListError,
  listNameErrorCopy,
  listSummaryLabel,
  moveEntry,
  setListNote,
  titleIdFromParam,
  updateList,
  validateListName,
} from "./lists";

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

describe("a list others can't see yet", () => {
  it("adds the 988 line, alone when others can still see the list", () => {
    const risk = (state: "staff" | "public") => ({ state, text: null, needsSupport: true });
    expect(listSummaryLabel({ ...list, held: risk("public") })).toBe(
      `Ranked · ${CRISIS_LINE_COPY}`,
    );
    expect(listSummaryLabel({ ...list, held: risk("staff") })).toBe(
      `Ranked · ${HELD_NOTE_COPY} · ${CRISIS_LINE_COPY}`,
    );
  });
  const held = (state: "checking" | "staff" | "removed") => ({
    state,
    text: null,
    needsSupport: false,
  });
  const list = { isRanked: true, isCollaborative: false };
  it("says so on its card only once staff have to look, or it was removed", () => {
    expect(listSummaryLabel({ ...list, held: null })).toBe("Ranked");
    expect(listSummaryLabel({ ...list, held: held("checking") })).toBe("Ranked");
    expect(listSummaryLabel({ ...list, held: held("staff") })).toBe(
      "Ranked · Only you can see this while we check it.",
    );
    expect(listSummaryLabel({ ...list, held: held("removed") })).toBe(
      "Ranked · Removed by Screenbuff",
    );
    expect(listSummaryLabel({ ...list, held: { ...held("removed"), needsSupport: true } })).toBe(
      `Ranked · Removed by Screenbuff · ${CRISIS_LINE_COPY}`,
    );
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

describe("sharedListLabel", () => {
  const owner = { id: "u1", username: "alice", display_name: "Alice", avatar_url: null };
  it("names the owner, and says when it's an invitation", () => {
    expect(sharedListLabel({ invited: true, owner })).toBe("Invited · by @alice");
    expect(sharedListLabel({ invited: false, owner })).toBe("by @alice");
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
    expect(listErrorCopy(new ListError("not_a_friend"))).toBe(
      "You can only invite people who follow you back.",
    );
    expect(listErrorCopy(new ListError("note_too_long"))).toBe(
      "Notes can be up to 280 characters.",
    );
    expect(listErrorCopy(new ListError("description_too_long"))).toBe(
      "Descriptions can be up to 1,000 characters.",
    );
    expect(listErrorCopy(new Error("offline"))).toBe("Something went wrong. Try again.");
  });
});

describe("length errors from the database", () => {
  const failing = (constraint: string) =>
    ({
      rpc: async () => ({
        error: { code: "23514", message: `violates check constraint "${constraint}"` },
      }),
    }) as unknown as ScreenbuffClient;

  it("maps a note or description that is too long", async () => {
    await expect(
      setListNote(failing("list_entries_note_length"), 1, 2, "x".repeat(281)),
    ).rejects.toMatchObject({ reason: "note_too_long" });
    await expect(
      updateList(failing("lists_description_length"), 1, {
        name: "A",
        description: "x".repeat(1001),
        ranked: false,
        collaborative: false,
      }),
    ).rejects.toMatchObject({ reason: "description_too_long" });
  });
});

describe("listErrorCopy with its own fallback", () => {
  it("uses it only when there is nothing better to say", () => {
    expect(listErrorCopy(new Error("offline"), "Not saved.")).toBe("Not saved.");
    expect(listErrorCopy(new ListError("duplicate"), "Not saved.")).toBe(
      "That's already on this list.",
    );
  });
});

describe("listNameErrorCopy", () => {
  it("explains each problem", () => {
    expect(listNameErrorCopy("empty")).toBe("Give your list a name.");
    expect(listNameErrorCopy("too_long")).toBe("Keep the name to 100 characters.");
  });
});

describe("listSummaryLabel", () => {
  it("names what kind of list it is, or nothing for a plain one", () => {
    expect(listSummaryLabel({ isRanked: true, isCollaborative: true })).toBe(
      "Ranked · With friends",
    );
    expect(listSummaryLabel({ isRanked: false, isCollaborative: true })).toBe("With friends");
    expect(listSummaryLabel({ isRanked: false, isCollaborative: false })).toBeUndefined();
  });
});

describe("titleIdFromParam", () => {
  it("reads a plain id and ignores anything else", () => {
    expect(titleIdFromParam("12")).toBe(12);
    expect(titleIdFromParam("12x")).toBeNull();
    expect(titleIdFromParam(undefined)).toBeNull();
    expect(titleIdFromParam(["1", "2"])).toBeNull();
  });
});

describe("createListWithTitle", () => {
  const input = { name: "A", description: null, ranked: false, collaborative: false };
  const client = (addError: object | null, calls: string[]) =>
    ({
      rpc: async (name: string) => {
        calls.push(name);
        return name === "create_list" ? { data: 7, error: null } : { data: null, error: addError };
      },
    }) as unknown as ScreenbuffClient;

  it("adds the title, and still succeeds when only that part fails", async () => {
    const calls: string[] = [];
    await expect(
      createListWithTitle(client({ message: "offline" }, calls), input, 3),
    ).resolves.toBe(7);
    expect(calls).toEqual(["create_list", "add_to_list"]);
  });

  it("only makes the list when there is no title", async () => {
    const calls: string[] = [];
    await expect(createListWithTitle(client(null, calls), input, null)).resolves.toBe(7);
    expect(calls).toEqual(["create_list"]);
  });
});

describe("listErrorCopy for limits", () => {
  it("uses the plan's wording for daily limits, links and limited accounts", () => {
    expect(listErrorCopy(new SafetyError("daily_limit_reached"))).toBe(
      "That's the limit for today. Try again tomorrow.",
    );
    expect(listErrorCopy(new SafetyError("links_not_allowed_yet"))).toBe(
      "Links unlock after you've been here a few days.",
    );
    expect(listErrorCopy(new SafetyError("account_limited"))).toBe(
      "Your account is limited right now, so you can't post this.",
    );
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  getMyHeldText,
  HELD_NOTE_COPY,
  HELD_REMOVED_COPY,
  type HeldRow,
  heldFormNotes,
  heldFormText,
  heldMark,
  heldNotes,
  heldProfileNotes,
  isHeld,
  kickChecks,
  readWithHeld,
  withMyHeldIdeas,
  withMyHeldProfile,
  withMyHeldText,
} from "./checks";
import type { ScreenbuffClient } from "./client";
import type { Profile } from "./profile";
import { CRISIS_LINE_COPY } from "./safety";

const row = (over: Partial<HeldRow> = {}): HeldRow => ({
  kind: "review",
  held_body: "My words",
  status: "pending",
  needs_support: false,
  ...over,
});
const MISSING = {
  code: "PGRST200",
  message: "Could not find a relationship between 'logs' and 'content_checks' in the schema cache",
};

describe("withMyHeldText", () => {
  it.each(["pending", "needs_claude", "needs_staff"])(
    "shows the author their waiting words (%s)",
    (status) => {
      const shown = withMyHeldText({ id: 1, review: null }, "review", [row({ status })]);
      expect(shown.review).toBe("My words");
      expect(shown.held).toMatchObject({ text: "My words" });
    },
  );

  it("leaves a row alone when nothing of yours is held", () => {
    // Other people's rows come back with no held rows: the database only shows you your own.
    const theirs = { id: 2, review: "Theirs", rating: 4 };
    expect(withMyHeldText(theirs, "review", [])).toEqual({ ...theirs, held: null });
    expect(withMyHeldText({ review: null }, "review", undefined)).toEqual({
      review: null,
      held: null,
    });
  });

  it("stays empty after the text is cleared (the held row is gone)", () => {
    expect(withMyHeldText({ review: null }, "review", []).review).toBeNull();
  });

  it("only takes words of the right kind", () => {
    const shown = withMyHeldText({ note: null }, "note", [row({ kind: "review" })], "list_note");
    expect(shown).toEqual({ note: null, held: null });
  });

  it("never presents removed words as published, but keeps them for the form", () => {
    const shown = withMyHeldText({ review: null }, "review", [row({ status: "rejected" })]);
    expect(shown.review).toBeNull();
    expect(shown.held).toEqual({ state: "removed", text: "My words", needsSupport: false });
    expect(heldFormText(shown.review, shown.held)).toBe("My words");
  });

  it("keeps text that is already public, even while staff look at it", () => {
    const shown = withMyHeldText({ review: "Old post" }, "review", [
      row({ status: "needs_staff", held_body: null }),
    ]);
    expect(shown).toEqual({ review: "Old post", held: null });
  });

  it("adds only the 988 line to a public text whose author may be at risk", () => {
    const rows = [row({ status: "needs_staff", held_body: null, needs_support: true })];
    const shown = withMyHeldText({ review: "Old post" }, "review", rows);
    expect(shown.review).toBe("Old post");
    expect(heldFormText(shown.review, shown.held)).toBe("Old post");
    expect(heldNotes(shown.held)).toEqual({ lines: [CRISIS_LINE_COPY], hidden: false });
  });

  it("ignores an approved row", () => {
    const held = [row({ status: "approved", held_body: null })];
    expect(withMyHeldText({ review: "Out now" }, "review", held).held).toBeNull();
  });
});

describe("heldMark", () => {
  const list = (status: string) => [row({ kind: "list", held_body: null, status })];
  it("marks a held row (comment, list, idea) only while it is really hidden", () => {
    expect(heldMark("list", list("needs_staff"), true)?.state).toBe("staff");
    expect(heldMark("list", list("needs_staff"), false)).toBeNull();
    expect(heldMark("list", list("pending"), true)?.state).toBe("checking");
    expect(heldMark("list", list("rejected"), true)?.state).toBe("removed");
    expect(heldMark("list", [], true)).toBeNull();
  });
  it("keeps the 988 line for public words whose author may be at risk, without calling them hidden", () => {
    const rows = [
      row({ kind: "list", held_body: null, status: "needs_staff", needs_support: true }),
    ];
    const held = heldMark("list", rows, false);
    expect(held).toEqual({ state: "public", text: null, needsSupport: true });
    expect(isHeld(held)).toBe(false);
    expect(heldNotes(held)).toEqual({ lines: [CRISIS_LINE_COPY], hidden: false });
    expect(heldFormNotes(held)).toEqual({ lines: [CRISIS_LINE_COPY], hidden: false });
    expect(isHeld(heldMark("list", rows, true))).toBe(true);
    expect(isHeld(null)).toBe(false);
    expect(isHeld(undefined)).toBe(false);
  });
});

describe("heldNotes", () => {
  const mark = (status: string, needs_support = false) =>
    heldMark("review", [row({ status, needs_support })], true);
  it("says nothing while the quick check runs", () => {
    expect(heldNotes(mark("pending")).lines).toEqual([]);
    expect(heldNotes(mark("needs_claude")).lines).toEqual([]);
    expect(heldNotes(null)).toEqual({ lines: [], hidden: false });
    expect(heldNotes(undefined)).toEqual({ lines: [], hidden: false });
  });
  it("explains the wait once a person has to look", () => {
    expect(HELD_NOTE_COPY).toBe("Only you can see this while we check it.");
    expect(heldNotes(mark("needs_staff"))).toEqual({ lines: [HELD_NOTE_COPY], hidden: true });
  });
  it("adds the 988 line when someone may be at risk", () => {
    expect(heldNotes(mark("needs_staff", true)).lines).toEqual([HELD_NOTE_COPY, CRISIS_LINE_COPY]);
  });
  it("says removed words were removed only where those words show (the form)", () => {
    expect(heldNotes(mark("rejected")).lines).toEqual([]);
    expect(heldFormNotes(mark("rejected"))).toEqual({
      lines: [HELD_REMOVED_COPY],
      hidden: true,
    });
    expect(heldFormNotes(mark("needs_staff")).lines).toEqual([HELD_NOTE_COPY]);
  });
  it("keeps the 988 line after words were removed because their author may be at risk", () => {
    const held = mark("rejected", true);
    expect(heldNotes(held)).toEqual({ lines: [CRISIS_LINE_COPY], hidden: true });
    expect(heldFormNotes(held)).toEqual({
      lines: [HELD_REMOVED_COPY, CRISIS_LINE_COPY],
      hidden: true,
    });
  });
});

describe("readWithHeld", () => {
  const signedIn = {
    auth: { getSession: async () => ({ data: { session: {} }, error: null }) },
  } as unknown as ScreenbuffClient;
  const signedOut = {
    auth: { getSession: async () => ({ data: { session: null }, error: null }) },
  } as unknown as ScreenbuffClient;

  it("asks for held words in the same request when signed in", async () => {
    const read = vi.fn(async () => ({ data: [], error: null }));
    await readWithHeld(signedIn, read);
    expect(read.mock.calls).toEqual([[true]]);
  });
  it("never asks when signed out", async () => {
    const read = vi.fn(async () => ({ data: [], error: null }));
    await readWithHeld(signedOut, read);
    expect(read.mock.calls).toEqual([[false]]);
  });
  it("counts a database without the table as nothing held", async () => {
    const read = vi.fn(async (held: boolean) =>
      held ? { data: null, error: MISSING } : { data: [1], error: null },
    );
    expect(await readWithHeld(signedIn, read)).toEqual({ data: [1], error: null });
  });
  it("hands back every other error, so a form never opens blank by mistake", async () => {
    const error = { code: "57014", message: "canceling statement due to statement timeout" };
    const read = vi.fn(async () => ({ data: null, error }));
    expect(await readWithHeld(signedIn, read)).toEqual({ data: null, error });
    expect(read).toHaveBeenCalledTimes(1);
  });
});

/** A signed-in client whose content_checks answers `held` and whose profiles answers `profile`. */
function clientWith(held: { data?: unknown; error?: unknown }, profile?: unknown, session = true) {
  const tables: string[] = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: session ? {} : null }, error: null }),
    },
    from: (table: string) => {
      tables.push(table);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "in", "eq"]) b[m] = () => b;
      b.single = async () => ({ data: profile, error: null });
      b.then = (resolve: (v: unknown) => unknown) =>
        resolve({ data: held.data ?? null, error: held.error ?? null });
      return b;
    },
  } as unknown as ScreenbuffClient;
  return { client, tables };
}

describe("getMyHeldText", () => {
  it("makes no request when signed out, or when there is nothing to ask about", async () => {
    const out = clientWith({ data: [] }, undefined, false);
    expect(await getMyHeldText(out.client, { kind: "profile" })).toEqual([]);
    expect(out.tables).toEqual([]);
    const none = clientWith({ data: [] });
    expect(await getMyHeldText(none.client, { kind: "idea", ids: [] })).toEqual([]);
    expect(none.tables).toEqual([]);
  });
  it("counts a missing table as nothing held, and throws anything else", async () => {
    const early = { code: "PGRST205", message: "Could not find the table 'public.content_checks'" };
    expect(await getMyHeldText(clientWith({ error: early }).client, { kind: "profile" })).toEqual(
      [],
    );
    const other = { code: "XX000", message: "boom" };
    await expect(
      getMyHeldText(clientWith({ error: other }).client, { kind: "profile" }),
    ).rejects.toEqual(other);
  });
});

describe("withMyHeldProfile", () => {
  const profile = {
    id: "me",
    username: "ann",
    display_name: null,
    bio: "Public bio",
  } as unknown as Profile;
  it("asks once, also when both are public", async () => {
    const { client, tables } = clientWith({ data: [] });
    const shown = await withMyHeldProfile(client, { ...profile, display_name: "Ann" });
    expect(tables).toEqual(["content_checks"]);
    expect(shown).toMatchObject({ display_name: "Ann", held: { displayName: null, bio: null } });
  });
  it("finds the 988 line for a public bio", async () => {
    const risk = { held_body: null, status: "needs_staff", needs_support: true };
    const { client } = clientWith({ data: [row({ kind: "bio", ...risk })] });
    const shown = await withMyHeldProfile(client, profile);
    expect(shown.bio).toBe("Public bio");
    expect(heldNotes(shown.held.bio)).toEqual({ lines: [CRISIS_LINE_COPY], hidden: false });
    expect(isHeld(shown.held.bio)).toBe(false);
  });
  it("shows a waiting name and keeps a removed bio out of sight", async () => {
    const { client } = clientWith({
      data: [
        row({ kind: "display_name", held_body: "Annie" }),
        row({ kind: "bio", held_body: "Bad bio", status: "rejected" }),
      ],
    });
    const shown = await withMyHeldProfile(client, { ...profile, bio: null });
    expect(shown.display_name).toBe("Annie");
    expect(shown.bio).toBeNull();
    expect(shown.held.bio).toMatchObject({ state: "removed", text: "Bad bio" });
  });
  it("reads the profile again when a name was approved between the two reads", async () => {
    const { client, tables } = clientWith(
      { data: [row({ kind: "display_name", held_body: null, status: "approved" })] },
      { ...profile, display_name: "Annie" },
    );
    const shown = await withMyHeldProfile(client, profile);
    expect(tables).toEqual(["content_checks", "profiles"]);
    expect(shown.display_name).toBe("Annie");
  });
});

describe("heldProfileNotes", () => {
  const name = { state: "staff", text: "Ann", needsSupport: false } as const;
  const bio = { state: "public", text: null, needsSupport: true } as const;
  it("says each line once for a name and a bio", () => {
    expect(heldProfileNotes({ displayName: name, bio: { ...name, text: "Hi" } })).toEqual({
      lines: [HELD_NOTE_COPY],
      hidden: true,
    });
    expect(heldProfileNotes({ displayName: name, bio })).toEqual({
      lines: [HELD_NOTE_COPY, CRISIS_LINE_COPY],
      hidden: true,
    });
  });
  it("hides nothing when only a public bio has a line, and is empty for others", () => {
    expect(heldProfileNotes({ displayName: null, bio })).toEqual({
      lines: [CRISIS_LINE_COPY],
      hidden: false,
    });
    expect(heldProfileNotes(undefined)).toEqual({ lines: [], hidden: false });
  });
});

describe("withMyHeldIdeas", () => {
  const idea = (id: number, authorUsername: string | null, hidden = false) => ({
    id,
    authorUsername,
    hidden,
  });
  it("doesn't call a public idea hidden while staff look at it", async () => {
    const check = { ...row({ kind: "idea", held_body: null, status: "needs_staff" }), idea_id: 1 };
    const plain = clientWith({ data: [check] });
    const [calm] = await withMyHeldIdeas(plain.client, [idea(1, "ann")], "ann");
    expect(heldNotes(calm?.held).lines).toEqual([]);
    const risk = clientWith({ data: [{ ...check, needs_support: true }] });
    const [worried] = await withMyHeldIdeas(risk.client, [idea(1, "ann")], "ann");
    expect(heldNotes(worried?.held)).toEqual({ lines: [CRISIS_LINE_COPY], hidden: false });
  });
  it("marks only your own ideas, and asks nothing when none are yours", async () => {
    const mine = { ...row({ kind: "idea", held_body: null, status: "needs_staff" }), idea_id: 1 };
    const { client } = clientWith({ data: [mine] });
    const [first, second] = await withMyHeldIdeas(
      client,
      [idea(1, "ann", true), idea(2, "bob")],
      "ann",
    );
    expect(first?.held?.state).toBe("staff");
    expect(second?.held).toBeNull();
    const others = clientWith({ data: [] });
    await withMyHeldIdeas(others.client, [idea(2, "bob")], "ann");
    await withMyHeldIdeas(others.client, [idea(2, "bob")], null);
    expect(others.tables).toEqual([]);
  });
});

describe("kickChecks", () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  it("wakes the checks function and does not wait for it", async () => {
    const invoke = vi.fn(() => new Promise(() => {}));
    const client = {
      auth: { getSession: async () => ({ data: { session: {} } }) },
      functions: { invoke },
    } as unknown as ScreenbuffClient;
    expect(kickChecks(client)).toBeUndefined();
    await settle();
    expect(invoke).toHaveBeenCalledWith("checks", { body: {} });
  });
  it("does nothing when signed out", async () => {
    const invoke = vi.fn();
    kickChecks({
      auth: { getSession: async () => ({ data: { session: null } }) },
      functions: { invoke },
    } as unknown as ScreenbuffClient);
    await settle();
    expect(invoke).not.toHaveBeenCalled();
  });
  it("never throws", async () => {
    expect(() => kickChecks({} as unknown as ScreenbuffClient)).not.toThrow();
    kickChecks({
      auth: { getSession: async () => ({ data: { session: {} } }) },
      functions: { invoke: async () => Promise.reject(new Error("offline")) },
    } as unknown as ScreenbuffClient);
    await settle(); // an unhandled rejection would fail the run
  });
});

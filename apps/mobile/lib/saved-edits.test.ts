import { heldFormText, type HeldText, type ListDetail, type Log } from "@screenbuff/db";
import { describe, expect, it } from "vitest";
import { withListNote, withListSettings, withSavedLog } from "./saved-edits";

const checking = (text: string | null): HeldText => ({
  state: "checking",
  text,
  needsSupport: false,
});
const log = (id: number, watched_on: string, over: Partial<Log> = {}) =>
  ({ id, watched_on, created_at: `${watched_on}T00:00:00Z`, review: null, ...over }) as Log;

describe("withSavedLog", () => {
  it("replaces the log that was edited, so its form opens with the new words", () => {
    const saved = log(1, "2026-12-01", { review: "New words", held: checking("New words") });
    const [first, ...rest] = withSavedLog([log(1, "2026-12-01", { review: "Old words" })], saved);
    expect(rest).toEqual([]);
    expect(heldFormText(first?.review, first?.held)).toBe("New words");
  });

  it("puts a new log in its place, newest first", () => {
    const logs = [log(3, "2026-12-10"), log(1, "2026-12-01")];
    expect(withSavedLog(logs, log(4, "2026-12-05")).map((l) => l.id)).toEqual([3, 4, 1]);
    const later = log(5, "2026-12-10", { created_at: "2026-12-10T09:00:00Z" });
    expect(withSavedLog(logs, later).map((l) => l.id)).toEqual([5, 3, 1]);
  });
});

const list = {
  id: 9,
  name: "Old name",
  description: "Old description",
  isRanked: false,
  isCollaborative: false,
  held: { state: "staff", text: null, needsSupport: false },
  entries: [
    { title: { id: 1 }, note: null, held: { state: "removed", text: "Bad", needsSupport: false } },
    { title: { id: 2 }, note: "Another", held: null },
  ],
} as unknown as ListDetail;

describe("a list you just changed", () => {
  it("has its new name and description, so Edit list doesn't open with the old ones", () => {
    const input = { name: "New name", description: null, ranked: true, collaborative: true };
    expect(withListSettings(list, input)).toMatchObject({
      name: "New name",
      description: null,
      isRanked: true,
      isCollaborative: true,
      held: null,
    });
  });

  it("keeps its mark when the words are the same", () => {
    const input = {
      name: "Old name",
      description: "Old description",
      ranked: true,
      collaborative: false,
    };
    expect(withListSettings(list, input).held).toEqual(list.held);
  });

  it("has the new note on that title only, in place of a removed one", () => {
    const next = withListNote(list, 1, "Better");
    expect(next.entries[0]).toMatchObject({ note: "Better", held: null });
    expect(next.entries[1]).toBe(list.entries[1]);
    const cleared = withListNote(list, 1, null).entries[0];
    expect(heldFormText(cleared?.note, cleared?.held)).toBe("");
  });
});

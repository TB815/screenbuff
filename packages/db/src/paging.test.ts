import { describe, expect, it } from "vitest";
import { appendPage } from "./paging";

const id = (x: { id: number }) => x.id;

describe("appendPage", () => {
  it("adds the next page, in order", () => {
    expect(appendPage([{ id: 3 }, { id: 2 }], [{ id: 1 }], id)).toEqual([
      { id: 3 },
      { id: 2 },
      { id: 1 },
    ]);
  });
  it("skips anything already showing, keeping the one that is", () => {
    const shown = { id: 2, note: "shown" };
    expect(
      appendPage(
        [shown],
        [
          { id: 2, note: "again" },
          { id: 1, note: "" },
        ],
        id,
      ),
    ).toEqual([shown, { id: 1, note: "" }]);
  });
});

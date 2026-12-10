import { describe, expect, it } from "vitest";
import { appendPage, firstPage, nextPage, refreshFirstPage } from "./paging";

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

const rows = (...ids: number[]) => ids.map((n) => ({ id: n }));
const ids = (list: { items: { id: number }[] }) => list.items.map(id);

describe("firstPage", () => {
  it("has more when the page is full", () => {
    expect(firstPage(rows(3, 2), 2)).toMatchObject({ last: { id: 2 }, hasMore: true });
    expect(firstPage(rows(3), 2)).toMatchObject({ last: { id: 3 }, hasMore: false });
    expect(firstPage(rows(), 2)).toEqual({ items: [], last: undefined, hasMore: false });
  });
});

describe("nextPage", () => {
  it("carries on from the last row received, even when every row was already showing", () => {
    const start = { items: rows(5, 4, 3, 2), last: { id: 4 }, hasMore: true };
    const page = rows(3, 2);
    const list = nextPage(start, start.last, page, 2, id);
    expect(ids(list)).toEqual([5, 4, 3, 2]);
    expect(list.last).toBe(page[1]);
    expect(list.hasMore).toBe(true);
    const after = nextPage(list, list.last!, rows(1), 2, id);
    expect(ids(after)).toEqual([5, 4, 3, 2, 1]);
    expect(after.hasMore).toBe(false);
  });
  it("ends on an empty page", () => {
    const start = firstPage(rows(2, 1), 2);
    expect(nextPage(start, start.last!, [], 2, id)).toEqual({ ...start, hasMore: false });
  });
  it("drops a page asked for before the list started over", () => {
    const old = firstPage(rows(3, 2), 2);
    const restarted = firstPage(rows(3, 2), 2);
    expect(nextPage(restarted, old.last!, rows(1), 2, id)).toBe(restarted);
  });
});

describe("refreshFirstPage", () => {
  const loaded = { items: rows(6, 5, 4, 3, 2), last: { id: 2 }, hasMore: true };
  it("puts new rows on top and keeps the older ones, with no gap", () => {
    const list = refreshFirstPage(loaded, rows(8, 7, 6), 3, id);
    expect(ids(list)).toEqual([8, 7, 6, 5, 4, 3, 2]);
    expect(list).toMatchObject({ last: { id: 2 }, hasMore: true });
  });
  it("drops a row that is gone", () => {
    expect(ids(refreshFirstPage(loaded, rows(6, 4, 3), 3, id))).toEqual([6, 4, 3, 2]);
  });
  it("starts over when the new page doesn't reach what was loaded", () => {
    expect(refreshFirstPage(loaded, rows(12, 11, 10), 3, id)).toMatchObject({
      items: rows(12, 11, 10),
      last: { id: 10 },
      hasMore: true,
    });
  });
  it("starts over when the new page is everything", () => {
    expect(refreshFirstPage(loaded, rows(6, 5), 3, id)).toMatchObject({
      items: rows(6, 5),
      hasMore: false,
    });
    expect(refreshFirstPage(loaded, [], 3, id)).toMatchObject({ items: [], hasMore: false });
  });
});

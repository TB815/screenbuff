import { describe, expect, it, vi } from "vitest";
import { applyItem } from "./apply.ts";
import { fakeImportDb, fakeTmdb, logItem, matchDeps, movie } from "./fakes.ts";

describe("applyItem", () => {
  it("matches, then applies the item for the job's owner", async () => {
    const db = fakeImportDb({
      items: [logItem("r1", movie("Heat", 1995))],
      cache: { "letterboxd:heat|1995": 77 },
    });
    const deps = matchDeps({ db });
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(deps, item!)).toBe("applied");
    expect(db.apply).toHaveBeenCalledWith(1, 77);
    expect(db.items[0]).toMatchObject({ status: "applied", titleId: 77 });
  });

  it("passes a skip and its reason through", async () => {
    const db = fakeImportDb({
      items: [logItem("r1", movie("Heat", 1995))],
      cache: { "letterboxd:heat|1995": 77 },
      applyAs: () => ({ status: "skipped", reason: "already_imported" }),
    });
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("skipped");
    expect(db.items[0]).toMatchObject({ status: "skipped", reason: "already_imported" });
  });

  it("uses the title the person picked without matching again", async () => {
    const tmdb = fakeTmdb();
    const db = fakeImportDb({ items: [logItem("r1", movie("Heat", 1995))] });
    const deps = matchDeps({ tmdb, db });
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(deps, { ...item!, titleId: 501 })).toBe("applied");
    expect(db.apply).toHaveBeenCalledWith(1, 501);
    expect(db.cachedMatch).not.toHaveBeenCalled();
  });

  it("marks an item unmatched when no title is found", async () => {
    const db = fakeImportDb({ items: [logItem("r1", movie("Nothing Like It", 1995))] });
    const deps = matchDeps({ tmdb: null, db });
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(deps, item!)).toBe("unmatched");
    expect(db.setItem).toHaveBeenCalledWith(1, "unmatched", undefined);
    expect(db.apply).not.toHaveBeenCalled();
  });

  it("marks an item failed when TMDB fails", async () => {
    const db = fakeImportDb({ items: [logItem("r1", movie("Heat", 1995))] });
    const deps = matchDeps({ tmdb: fakeTmdb(), db });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(deps, item!)).toBe("failed");
    expect(db.items[0]).toMatchObject({ status: "failed", reason: "tmdb_unavailable" });
    warn.mockRestore();
  });

  it("marks an item failed when writing it fails", async () => {
    const db = fakeImportDb({
      items: [logItem("r1", movie("Heat", 1995))],
      cache: { "letterboxd:heat|1995": 77 },
      applyAs: () => {
        throw new Error("apply_import_item: invalid input syntax for type date");
      },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("failed");
    expect(db.items[0]).toMatchObject({ status: "failed", reason: "apply_failed" });
    warn.mockRestore();
  });

  it("reports a cancelled job instead of failing the item", async () => {
    const db = fakeImportDb({
      items: [logItem("r1", movie("Heat", 1995))],
      cache: { "letterboxd:heat|1995": 77 },
    });
    db.state.status = "cancelled";
    const [item] = await db.pendingItems(1, 10);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("cancelled");
    expect(db.items[0]!.status).toBe("pending");
  });
});

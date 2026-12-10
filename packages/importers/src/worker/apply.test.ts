import { describe, expect, it, vi } from "vitest";
import { TmdbError } from "@screenbuff/catalog";
import type { ImportItem } from "../types.ts";
import { applyItem, describeError } from "./apply.ts";
import { fakeImportDb, fakeTmdb, logItem, matchDeps, movie } from "./fakes.ts";

describe("applyItem", () => {
  it("matches, then applies the item for the job's owner", async () => {
    const db = fakeImportDb({
      items: [logItem("r1", movie("Heat", 1995))],
      cache: { "letterboxd:heat|1995": 77 },
    });
    const deps = matchDeps({ db });
    const [item] = await db.pendingItems(1, 10, 0);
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
    const [item] = await db.pendingItems(1, 10, 0);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("skipped");
    expect(db.items[0]).toMatchObject({ status: "skipped", reason: "already_imported" });
  });

  it("uses the title the person picked without matching again", async () => {
    const tmdb = fakeTmdb();
    const db = fakeImportDb({ items: [logItem("r1", movie("Heat", 1995))] });
    const deps = matchDeps({ tmdb, db });
    const [item] = await db.pendingItems(1, 10, 0);
    expect(await applyItem(deps, { ...item!, titleId: 501 })).toBe("applied");
    expect(db.apply).toHaveBeenCalledWith(1, 501);
    expect(db.cachedMatch).not.toHaveBeenCalled();
  });

  it("marks an item unmatched when no title is found", async () => {
    const db = fakeImportDb({ items: [logItem("r1", movie("Nothing Like It", 1995))] });
    const deps = matchDeps({ tmdb: null, db });
    const [item] = await db.pendingItems(1, 10, 0);
    expect(await applyItem(deps, item!)).toBe("unmatched");
    expect(db.setItem).toHaveBeenCalledWith(1, "unmatched", undefined);
    expect(db.apply).not.toHaveBeenCalled();
  });

  it("puts an item back for a later run when TMDB fails, and fails it on the third try", async () => {
    const db = fakeImportDb({ items: [logItem("r1", movie("Heat", 1995))] });
    const deps = matchDeps({ tmdb: fakeTmdb(), db });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [item] = await db.pendingItems(1, 10, 0);
    expect(await applyItem(deps, item!)).toBe("retry");
    expect(db.items[0]).toMatchObject({
      status: "pending",
      reason: "tmdb_unavailable",
      attempts: 1,
    });
    expect(await applyItem(deps, item!)).toBe("retry");
    expect(await applyItem(deps, item!)).toBe("failed");
    expect(db.items[0]).toMatchObject({
      status: "failed",
      reason: "tmdb_unavailable",
      attempts: 3,
    });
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
    const [item] = await db.pendingItems(1, 10, 0);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("retry");
    expect(db.items[0]).toMatchObject({ status: "pending", reason: "apply_failed", attempts: 1 });
    await applyItem(matchDeps({ db }), item!);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("failed");
    expect(db.items[0]).toMatchObject({ status: "failed", reason: "apply_failed" });
    warn.mockRestore();
  });

  it("logs only a short description of an error, never the item", async () => {
    const secret = "my private review text";
    const db = fakeImportDb({
      items: [{ ...logItem("r1", movie("Heat", 1995)), review: secret } as ImportItem],
      cache: { "letterboxd:heat|1995": 77 },
      applyAs: (payload) => {
        throw Object.assign(new Error("apply_import_item: boom"), { code: "XX000", payload });
      },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [item] = await db.pendingItems(1, 10, 0);
    await applyItem(matchDeps({ db }), item!);
    const logged = warn.mock.calls.flat();
    expect(logged.every((a) => typeof a === "string")).toBe(true);
    expect(logged.join(" ")).toContain("XX000");
    expect(logged.join(" ")).not.toContain(secret);
    warn.mockRestore();
  });

  it("describeError keeps the code and a short message", () => {
    expect(describeError(new TmdbError(503, "TMDB 503 for /movie/1"))).toMatch(/503/);
    expect(describeError(new Error("x".repeat(500))).length).toBeLessThan(260);
    expect(describeError({ anything: "else" })).toBe("unknown error");
  });

  it("reports a cancelled job instead of failing the item", async () => {
    const db = fakeImportDb({
      items: [logItem("r1", movie("Heat", 1995))],
      cache: { "letterboxd:heat|1995": 77 },
    });
    db.state.status = "cancelled";
    const [item] = await db.pendingItems(1, 10, 0);
    expect(await applyItem(matchDeps({ db }), item!)).toBe("cancelled");
    expect(db.items[0]!.status).toBe("pending");
  });
});

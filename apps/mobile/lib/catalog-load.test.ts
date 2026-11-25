import { describe, expect, it, vi } from "vitest";
import { decodeParam, loadCatalogItem } from "./catalog-load";

type Row = { id: number; details_synced_at: string | null };
const full: Row = { id: 1, details_synced_at: "2026-11-25T00:00:00Z" };
const stub: Row = { id: 1, details_synced_at: null };

describe("decodeParam", () => {
  it("decodes escapes and leaves broken ones alone", () => {
    expect(decodeParam("1-am%C3%A9lie")).toBe("1-amélie");
    expect(decodeParam("1-100%")).toBe("1-100%");
  });
});

describe("loadCatalogItem", () => {
  it("is not found for a link without an id", async () => {
    const read = vi.fn();
    expect(await loadCatalogItem("harbor-lights", read, vi.fn())).toEqual({
      status: "not_found",
    });
    expect(await loadCatalogItem(undefined, read, vi.fn())).toEqual({ status: "not_found" });
    expect(await loadCatalogItem(["1", "2"], read, vi.fn())).toEqual({ status: "not_found" });
    expect(read).not.toHaveBeenCalled();
  });

  it("uses our copy when it has details, whatever the name in the link", async () => {
    const read = vi.fn().mockResolvedValue(full);
    const ensure = vi.fn();
    expect(await loadCatalogItem("900000001-oops", read, ensure)).toEqual({
      status: "ok",
      data: full,
    });
    expect(read).toHaveBeenCalledWith(900000001);
    expect(ensure).not.toHaveBeenCalled();
  });

  it("fetches a missing title, then reads it again", async () => {
    const read = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(full);
    const ensure = vi.fn().mockResolvedValue({ status: "ok" });
    expect(await loadCatalogItem("42", read, ensure)).toEqual({ status: "ok", data: full });
    expect(ensure).toHaveBeenCalledWith(42);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("is not found when TMDB doesn't know it", async () => {
    const ensure = vi.fn().mockResolvedValue({ status: "not_found" });
    expect(await loadCatalogItem("42", vi.fn().mockResolvedValue(null), ensure)).toEqual({
      status: "not_found",
    });
  });

  it("shows the stub when TMDB can't be reached", async () => {
    const read = vi.fn().mockResolvedValue(stub);
    const ensure = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await loadCatalogItem("42", read, ensure)).toEqual({ status: "ok", data: stub });
  });

  it("is unavailable with nothing to show", async () => {
    const ensure = vi.fn().mockResolvedValue({ status: "unavailable" });
    expect(await loadCatalogItem("42", vi.fn().mockResolvedValue(null), ensure)).toEqual({
      status: "unavailable",
    });
  });

  it("is unavailable when our own copy can't be read", async () => {
    const read = vi.fn().mockRejectedValue(new Error("network"));
    expect(await loadCatalogItem("42", read, vi.fn())).toEqual({ status: "unavailable" });
  });
});

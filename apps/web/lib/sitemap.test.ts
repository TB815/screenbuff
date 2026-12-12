import type { ScreenbuffClient } from "@screenbuff/db";
import { describe, expect, it, vi } from "vitest";
import {
  chunkCount,
  parseSitemapId,
  safeSitemapEntries,
  SITEMAP_PAGE,
  sitemapEntries,
  sitemapId,
} from "./sitemap";

describe("sitemap ids", () => {
  it("round-trips a kind and a page", () => {
    expect(parseSitemapId(sitemapId("lists", 2))).toEqual({ kind: "lists", page: 2 });
    expect(parseSitemapId(sitemapId("titles", 0))).toEqual({ kind: "titles", page: 0 });
  });

  it("refuses ids it never made", () => {
    expect(parseSitemapId(99_000)).toBeNull();
    expect(parseSitemapId(-1)).toBeNull();
    expect(parseSitemapId(Number.NaN)).toBeNull();
  });

  it("keeps each file at 45,000 addresses or fewer", () => {
    expect(SITEMAP_PAGE).toBe(45_000);
    expect(chunkCount(0)).toBe(0);
    expect(chunkCount(1)).toBe(1);
    expect(chunkCount(45_000)).toBe(1);
    expect(chunkCount(45_001)).toBe(2);
  });
});

describe("sitemap before the database update lands", () => {
  // Deploy-gap fallback (remove later): the sitemap functions don't exist yet in the old database.
  const missing = {
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "not in schema cache" } }),
  } as unknown as ScreenbuffClient;

  it("lists nothing, instead of failing, when the profile and show functions are missing", async () => {
    expect(await sitemapEntries(missing, sitemapId("profiles", 0), "https://x.test")).toEqual([]);
    expect(await sitemapEntries(missing, sitemapId("best-episodes", 0), "https://x.test")).toEqual(
      [],
    );
  });

  it("still fails on a real database error", async () => {
    const broken = {
      rpc: async () => ({ data: null, error: { code: "XX000", message: "boom" } }),
    } as unknown as ScreenbuffClient;
    await expect(sitemapEntries(broken, sitemapId("profiles", 0), "https://x.test")).rejects.toThrow(
      "boom",
    );
  });
});

describe("safeSitemapEntries", () => {
  it("gives an empty file, and logs, when the database fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = {
      rpc: async () => ({ data: null, error: { code: "XX000", message: "boom" } }),
    } as unknown as ScreenbuffClient;
    expect(await safeSitemapEntries(broken, sitemapId("profiles", 0), "https://x.test")).toEqual([]);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("gives an empty file for an id it never made", async () => {
    expect(await safeSitemapEntries({} as ScreenbuffClient, 99_000, "https://x.test")).toEqual([]);
  });
});

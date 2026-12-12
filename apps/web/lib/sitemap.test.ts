import { describe, expect, it } from "vitest";
import { chunkCount, parseSitemapId, SITEMAP_PAGE, sitemapId } from "./sitemap";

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

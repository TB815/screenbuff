import { beforeEach, describe, expect, it, vi } from "vitest";

const env = { SITE_URL: "https://screenbuff.app", SITE_INDEXING: true };
vi.mock("./env", () => ({ publicEnv: () => env }));
vi.mock("./sitemap", () => ({
  sitemapIds: async () => [{ id: 0 }, { id: 1000 }],
}));
vi.mock("./supabase/anon", () => ({ createAnonClient: () => ({}) }));

const { default: robots } = await import("../app/robots");

describe("robots", () => {
  beforeEach(() => {
    env.SITE_INDEXING = true;
    vi.stubEnv("VERCEL_ENV", "production");
  });

  it("allows crawling when indexing is on, keeping private areas out and listing the sitemaps", async () => {
    const result = await robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.allow).toBe("/");
    expect(rule?.disallow).toEqual([
      "/admin",
      "/settings",
      "/home",
      "/notifications",
      "/card",
      "/welcome",
    ]);
    expect(result.sitemap).toEqual([
      "https://screenbuff.app/sitemap/0.xml",
      "https://screenbuff.app/sitemap/1000.xml",
    ]);
  });

  it("disallows everything when indexing is off", async () => {
    env.SITE_INDEXING = false;
    const result = await robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.disallow).toBe("/");
    expect(rule?.allow).toBeUndefined();
    expect(result.sitemap).toBeUndefined();
  });

  it("disallows everything on a preview deployment even with indexing on", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const result = await robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.disallow).toBe("/");
    expect(result.sitemap).toBeUndefined();
  });
});

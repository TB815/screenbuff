import { beforeEach, describe, expect, it, vi } from "vitest";

const env = { SITE_URL: "https://screenbuff.app", SITE_INDEXING: true };
vi.mock("./env", () => ({ publicEnv: () => env }));

const { default: robots } = await import("../app/robots");

function firstRule(result: ReturnType<typeof robots>) {
  return Array.isArray(result.rules) ? result.rules[0] : result.rules;
}

describe("robots", () => {
  beforeEach(() => {
    env.SITE_INDEXING = true;
    vi.stubEnv("VERCEL_ENV", "production");
  });

  it("allows crawling when indexing is on, keeps private areas out and names the sitemap index", () => {
    const result = robots();
    const rule = firstRule(result);
    expect(rule?.allow).toBe("/");
    expect(rule?.disallow).toEqual(["/admin", "/settings", "/home", "/notifications", "/welcome"]);
    // Link-preview robots must be able to fetch the share-card images.
    expect(rule?.disallow).not.toContain("/card");
    expect(result.sitemap).toBe("https://screenbuff.app/sitemap-index.xml");
  });

  it("disallows everything when indexing is off", () => {
    env.SITE_INDEXING = false;
    const result = robots();
    expect(firstRule(result)?.disallow).toBe("/");
    expect(firstRule(result)?.allow).toBeUndefined();
    expect(result.sitemap).toBeUndefined();
  });

  it("disallows everything on a preview deployment even with indexing on", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const result = robots();
    expect(firstRule(result)?.disallow).toBe("/");
    expect(result.sitemap).toBeUndefined();
  });
});

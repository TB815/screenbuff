import { describe, expect, it } from "vitest";
import { cardUrl, reviewCardText } from "./share";

const site = "https://screenbuff.vercel.app";

describe("cardUrl", () => {
  it("builds each path", () => {
    expect(cardUrl(site, { kind: "review", logId: 7 }, "story")).toBe(
      `${site}/card/review/7?shape=story`,
    );
    expect(cardUrl(site, { kind: "top5", logId: 8 }, "square")).toBe(
      `${site}/card/top5/8?shape=square`,
    );
    expect(cardUrl(site, { kind: "list", listId: 9 }, "link")).toBe(
      `${site}/card/list/9?shape=link`,
    );
    expect(cardUrl(site, { kind: "favorites", username: "ann", media: "tv" }, "story")).toBe(
      `${site}/card/favorites/ann/tv?shape=story`,
    );
    expect(cardUrl(site, { kind: "wrapped", year: 2026, slide: 3 }, "square")).toBe(
      `${site}/card/wrapped/2026/3?shape=square`,
    );
  });
  it("does not double the slash", () => {
    expect(cardUrl(`${site}/`, { kind: "review", logId: 1 }, "link")).toBe(
      `${site}/card/review/1?shape=link`,
    );
  });
  it("encodes the username", () => {
    expect(
      cardUrl(site, { kind: "favorites", username: "a b", media: "movie" }, "story"),
    ).toContain("/a%20b/");
  });
});

describe("reviewCardText", () => {
  it("returns null for spoilers, nothing, or blank text", () => {
    expect(reviewCardText("Great", true)).toBeNull();
    expect(reviewCardText(null, false)).toBeNull();
    expect(reviewCardText("   ", false)).toBeNull();
  });
  it("keeps short text as it is", () => {
    expect(reviewCardText("  Loved it  ", false)).toBe("Loved it");
  });
  it("keeps exactly 280 characters", () => {
    const text = "a".repeat(280);
    expect(reviewCardText(text, false)).toBe(text);
  });
  it("cuts a 20,000 character review at a word boundary", () => {
    const out = reviewCardText("word ".repeat(4000), false) ?? "";
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(281);
    expect(out.slice(0, -1)).toMatch(/word$/);
  });
  it("cuts a single long word hard", () => {
    const out = reviewCardText("x".repeat(500), false) ?? "";
    expect(out).toBe(`${"x".repeat(280)}…`);
  });
  it("never splits an emoji at the cut", () => {
    const out = reviewCardText("a".repeat(279) + "😀😀 more", false) ?? "";
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/[\uD800-\uDBFF]…$/);
    expect(out).not.toMatch(/^[\s\S]*[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

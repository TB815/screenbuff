import { describe, expect, it } from "vitest";
import { imageUrl } from "./images.ts";

describe("imageUrl", () => {
  it("builds a TMDB image URL", () => {
    expect(imageUrl("/x.jpg", "w342")).toBe("https://image.tmdb.org/t/p/w342/x.jpg");
  });
  it("returns null for a missing path", () => {
    expect(imageUrl(null, "w342")).toBeNull();
  });
});

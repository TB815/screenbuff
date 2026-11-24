import { describe, expect, it } from "vitest";
import { textLineHeight } from "./textLineHeight";

describe("textLineHeight", () => {
  // A bare number is read as "times the font size" on phones too (Tamagui multiplies it),
  // which made the wordmark thousands of points tall on Android. Always use points.
  it("returns an exact point value, never a bare multiplier", () => {
    expect(textLineHeight(67)).toBe("67px");
    expect(textLineHeight(23)).toBe("23px");
  });
});

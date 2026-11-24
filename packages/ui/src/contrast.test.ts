import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

describe("contrastRatio", () => {
  it("black on white is 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });
  it("same color is 1", () => {
    expect(contrastRatio("#4458D6", "#4458D6")).toBe(1);
  });
  it("is symmetric and case-insensitive", () => {
    expect(contrastRatio("#171615", "#F2EEE6")).toBeCloseTo(
      contrastRatio("#f2eee6", "#171615"),
      10,
    );
  });
});

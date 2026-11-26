import { describe, expect, it } from "vitest";
import { RATING_STEPS, clampRating, formatRating } from "./rating";

describe("rating helpers", () => {
  it("has ten half-star steps from 0.5 to 5", () => {
    expect(RATING_STEPS).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
  });

  it("rounds to the nearest half and clamps to 0.5-5", () => {
    expect(clampRating(3.3)).toBe(3.5);
    expect(clampRating(3.2)).toBe(3);
    expect(clampRating(0)).toBe(0.5);
    expect(clampRating(-2)).toBe(0.5);
    expect(clampRating(9)).toBe(5);
    expect(clampRating(4.5)).toBe(4.5);
  });

  it("formats with one decimal", () => {
    expect(formatRating(4)).toBe("4.0");
    expect(formatRating(4.5)).toBe("4.5");
    expect(formatRating(0.5)).toBe("0.5");
  });
});

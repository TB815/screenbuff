import { describe, expect, it } from "vitest";
import { parseReviewParam, withoutSpoilers } from "./reviews";

describe("withoutSpoilers", () => {
  it("blanks the text of a spoiler review and leaves the rest alone", () => {
    expect(withoutSpoilers({ id: 1, containsSpoilers: true, review: "He did it" })).toEqual({
      id: 1,
      containsSpoilers: true,
      review: "",
    });
    const safe = { containsSpoilers: false, review: "Great" };
    expect(withoutSpoilers(safe)).toEqual(safe);
    const logged = { containsSpoilers: true, review: null };
    expect(withoutSpoilers(logged)).toEqual(logged);
  });
});

describe("parseReviewParam", () => {
  it("reads a plain positive id and nothing else", () => {
    expect(parseReviewParam("42")).toBe(42);
    for (const bad of ["", "0", "-1", "4.2", "42-x", "abc", "99999999999999999999"]) {
      expect(parseReviewParam(bad)).toBeNull();
    }
  });
});

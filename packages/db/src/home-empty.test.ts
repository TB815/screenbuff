import { describe, expect, it } from "vitest";
import { homeEmpty } from "./home-empty";

const nothing = { rows: 0, recent: 0, feed: 0, failed: false };

describe("homeEmpty", () => {
  it("is empty only when everything loaded and there was nothing", () => {
    expect(homeEmpty(nothing)).toBe("empty");
  });
  it("says it failed, not that there's nothing, when the rows or diary didn't load", () => {
    expect(homeEmpty({ ...nothing, failed: true })).toBe("failed");
  });
  it("shows neither when there is something on the page", () => {
    for (const some of [{ rows: 1 }, { recent: 1 }, { feed: 1 }]) {
      expect(homeEmpty({ ...nothing, ...some })).toBeNull();
    }
    expect(homeEmpty({ ...nothing, rows: 1, failed: true })).toBeNull();
  });
});

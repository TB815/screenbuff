import { describe, expect, it } from "vitest";
import { searchStatus } from "./search-status";

describe("searchStatus", () => {
  it("shows titles without waiting for people and lists", () => {
    expect(searchStatus(["film"], undefined)).toBeNull();
  });
  it("is still searching until the titles are in", () => {
    expect(searchStatus(undefined, undefined)).toBe("searching");
    expect(searchStatus(undefined, ["alice"])).toBe("searching");
    expect(searchStatus(undefined, null)).toBe("searching");
  });
  it("is empty only once both halves came back with nothing", () => {
    expect(searchStatus([], undefined)).toBe("searching");
    expect(searchStatus([], [])).toBe("empty");
    expect(searchStatus([], ["alice"])).toBeNull();
  });
  it("says so when titles failed, whatever else was found", () => {
    expect(searchStatus(null, undefined)).toBe("failed");
    expect(searchStatus(null, ["alice"])).toBe("failed");
  });
  it("blames people and lists failing only when there is nothing else to show", () => {
    expect(searchStatus(["film"], null)).toBeNull();
    expect(searchStatus([], null)).toBe("failed");
  });
});

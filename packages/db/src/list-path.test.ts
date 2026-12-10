import { describe, expect, it } from "vitest";
import { listPath, parseListParam } from "./list-path";

describe("listPath", () => {
  it("puts the slug after the id", () => {
    expect(listPath(12, "Train Movies")).toBe("/list/12-train-movies");
    expect(listPath(3, "!!!")).toBe("/list/3-untitled");
  });
});

describe("parseListParam", () => {
  it("reads the id alone or with any slug", () => {
    expect(parseListParam("12")).toBe(12);
    expect(parseListParam("12-train-movies")).toBe(12);
    expect(parseListParam("12-old-name")).toBe(12);
  });
  it("rejects anything without a leading id", () => {
    expect(parseListParam("train-movies")).toBeNull();
    expect(parseListParam("0")).toBeNull();
    expect(parseListParam("")).toBeNull();
  });
});

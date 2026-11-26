import { describe, expect, it } from "vitest";
import { parseTitleParam, personPath, slugify, titlePath } from "./slug.ts";

describe("slugify", () => {
  it("lowercases, strips accents and joins with dashes", () => {
    expect(slugify("Amélie Rêve: Part II!")).toBe("amelie-reve-part-ii");
  });
  it("returns untitled when nothing is left", () => {
    expect(slugify("!!!")).toBe("untitled");
    expect(slugify("")).toBe("untitled");
  });
  it("caps at 80 characters without a trailing dash", () => {
    const s = slugify("word ".repeat(40));
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.endsWith("-")).toBe(false);
  });
});

describe("paths", () => {
  it("builds title and person paths", () => {
    expect(titlePath({ media_type: "movie", tmdb_id: 900000001, name: "The Long Intermission" })).toBe(
      "/movie/900000001-the-long-intermission",
    );
    expect(personPath({ tmdb_id: 17419, name: "Bryan Cranston" })).toBe("/person/17419-bryan-cranston");
  });
});

describe("parseTitleParam", () => {
  it("parses id and slug", () => {
    expect(parseTitleParam("693134-dune-part-two")).toEqual({ tmdbId: 693134, slug: "dune-part-two" });
  });
  it("accepts a bare id", () => {
    expect(parseTitleParam("42")).toEqual({ tmdbId: 42, slug: "" });
  });
  it("rejects junk", () => {
    expect(parseTitleParam("abc")).toBeNull();
    expect(parseTitleParam("0-x")).toBeNull();
    expect(parseTitleParam("")).toBeNull();
  });
});

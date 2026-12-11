import { describe, expect, it } from "vitest";
import { mutedMatch } from "./muted-words";

describe("mutedMatch", () => {
  it("returns null for an empty list or empty text", () => {
    expect(mutedMatch("anything at all", [])).toBeNull();
    expect(mutedMatch("", ["rose"])).toBeNull();
  });

  it("ignores upper and lower case", () => {
    expect(mutedMatch("What a ROSE", ["rose"])).toBe("rose");
    expect(mutedMatch("what a rose", ["ROSE"])).toBe("ROSE");
  });

  it("ignores accents", () => {
    expect(mutedMatch("I loved Amélie", ["amelie"])).toBe("amelie");
    expect(mutedMatch("I loved Amelie", ["Amélie"])).toBe("Amélie");
  });

  it("only matches whole words", () => {
    expect(mutedMatch("Rose died", ["Rose"])).toBe("Rose");
    expect(mutedMatch("Roseanne is on", ["Rose"])).toBeNull();
    expect(mutedMatch("a prose style", ["rose"])).toBeNull();
    expect(mutedMatch("(rose), then", ["rose"])).toBe("rose");
  });

  it("matches phrases with spaces", () => {
    expect(mutedMatch("He is the killer, really.", ["the killer"])).toBe("the killer");
    expect(mutedMatch("the   killer", ["the killer"])).toBe("the killer");
    expect(mutedMatch("the serial killer", ["the killer"])).toBeNull();
  });

  it("returns the first phrase in the list that matches", () => {
    expect(mutedMatch("twist ending", ["zebra", "ending", "twist"])).toBe("ending");
  });

  it("copes with characters that mean something in a pattern", () => {
    expect(mutedMatch("what? who", ["what?"])).toBe("what?");
    expect(mutedMatch("c++ is hard", ["c++"])).toBe("c++");
    expect(mutedMatch("anything", ["(", ".*"])).toBeNull();
  });
});

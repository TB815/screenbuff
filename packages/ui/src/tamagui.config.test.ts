import { describe, expect, it } from "vitest";
import { tamaguiConfig } from "./tamagui.config";

describe("tamagui config", () => {
  it("builds with both themes and the five font families", () => {
    expect(Object.keys(tamaguiConfig.themes)).toEqual(expect.arrayContaining(["dark", "light"]));
    expect(Object.keys(tamaguiConfig.fonts).sort()).toEqual([
      "display",
      "fat",
      "mono",
      "review",
      "ui",
    ]);
  });
});

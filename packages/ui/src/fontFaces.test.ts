import { describe, expect, it } from "vitest";
import { fontFamilies, nativeFontFaces } from "./fonts";
import { tamaguiConfig } from "./tamagui.config";
import { fontWeight } from "./tokens";

// The name Tamagui will use on phones for this family at this weight.
function nativeFace(font: "ui" | "display", weight: string): unknown {
  const face = (tamaguiConfig.fonts[font] as { face?: Record<string, { normal?: unknown }> }).face;
  const value = face?.[weight]?.normal;
  return typeof value === "object" && value !== null && "val" in value ? value.val : value;
}

describe("native font faces", () => {
  it("gives every weight the components use its own font file on phones", () => {
    expect(nativeFace("ui", fontWeight.regular)).toBe(fontFamilies.ui);
    expect(nativeFace("ui", fontWeight.medium)).toBe(nativeFontFaces.ui[500]);
    expect(nativeFace("ui", fontWeight.semibold)).toBe(nativeFontFaces.ui[600]);
    expect(nativeFace("display", fontWeight.bold)).toBe(fontFamilies.display);
  });
});

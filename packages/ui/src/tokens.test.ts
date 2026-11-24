import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { themes } from "./tokens";

const AA = 4.5;

describe("theme values", () => {
  it("copies design values exactly", () => {
    expect(themes.dark.bg).toBe("#171615");
    expect(themes.light.accent).toBe("#4458D6");
  });
});

describe.each(["dark", "light"] as const)("%s theme contrast (AA)", (name) => {
  const t = themes[name];
  const pairs: Array<[string, string, string]> = [
    ["text", t.text, t.bg],
    ["textSoft", t.textSoft, t.bg],
    ["textMuted", t.textMuted, t.bg],
    ["text", t.text, t.surface1],
    ["textSoft", t.textSoft, t.surface1],
    ["textMuted", t.textMuted, t.surface1],
    ["onAccent on accent", t.onAccent, t.accent],
    ["onSticker on sticker", t.onSticker, t.sticker],
    ["onDanger on danger", t.onDanger, t.danger],
  ];
  it.each(pairs)("%s", (_label, fg, bg) => {
    const ratio = contrastRatio(fg, bg);
    expect(ratio).toBeGreaterThanOrEqual(AA);
  });
});

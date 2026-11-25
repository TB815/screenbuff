/** The keyboard-focus ring for controls on the web (Tamagui 3.3.3 has no keyboard-only focus state, so a click shows it too). */
export const focusRing = {
  outlineStyle: "solid",
  outlineColor: "$accent",
  outlineWidth: { default: 0, focus: 2 },
} as const;

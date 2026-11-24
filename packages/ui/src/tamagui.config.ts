import { createFont, createTamagui, createTokens } from "tamagui";
import { fontFamilies } from "./fonts";
import { fontSize, fontWeight, lineHeight, radius, space, themes } from "./tokens";

/** Size scale shared by space and size tokens (4pt grid). */
const sizes = { 0: 0, ...space };

const scale = {
  1: fontSize.label,
  2: fontSize.caption,
  3: fontSize.bodySm,
  4: fontSize.body,
  5: fontSize.subheading,
  6: fontSize.heading,
  7: fontSize.title,
  8: fontSize.displayLg,
  9: fontSize.displayXl,
  10: fontSize.fatMd,
  11: fontSize.fatLg,
  12: fontSize.fatXl,
} as const;

const makeFont = (family: string, weight: string, lh: number, letterSpacing = 0) =>
  createFont({
    family,
    size: scale,
    lineHeight: Object.fromEntries(Object.entries(scale).map(([k, v]) => [k, Math.round(v * lh)])),
    weight: { 4: weight },
    letterSpacing: { 4: letterSpacing },
  });

const tokens = createTokens({
  size: sizes,
  space: sizes,
  radius: {
    0: 0,
    xs: radius.xs,
    sm: radius.sm,
    md: radius.md,
    lg: radius.lg,
    xl: radius.xl,
    pill: radius.pill,
  },
  zIndex: { 0: 0, 1: 100, 2: 200 },
  color: {},
});

/** Tamagui config built from tokens.ts. Dark is the default: apps render <TamaguiProvider defaultTheme="dark">. */
export const tamaguiConfig = createTamagui({
  tokens,
  themes,
  fonts: {
    fat: makeFont(fontFamilies.fat, fontWeight.regular, lineHeight.tight),
    display: makeFont(
      fontFamilies.display,
      fontWeight.bold,
      lineHeight.snug,
      -0.02 * fontSize.title,
    ),
    ui: makeFont(fontFamilies.ui, fontWeight.regular, lineHeight.body),
    review: makeFont(fontFamilies.review, fontWeight.regular, lineHeight.review),
    mono: makeFont(fontFamilies.mono, fontWeight.regular, lineHeight.body),
  },
  defaultFont: "ui",
});

export type AppTamaguiConfig = typeof tamaguiConfig;

declare module "tamagui" {
  // Tamagui's documented way to type the config; the empty extends is intentional.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppTamaguiConfig {}
}

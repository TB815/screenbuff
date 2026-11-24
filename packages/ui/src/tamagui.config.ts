import { createFont, createTamagui, createTokens } from "tamagui";
import { fontFamilies, nativeFontFaces } from "./fonts";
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

/** Tamagui's face map: weight -> the font name registered for that weight on phones. */
const faces = (byWeight: Record<number, string>) =>
  Object.fromEntries(Object.entries(byWeight).map(([w, name]) => [w, { normal: name }]));

const makeFont = (
  family: string,
  weight: string,
  lh: number,
  letterSpacing = 0,
  face?: Record<number, string>,
) =>
  createFont({
    family,
    ...(face ? { face: faces(face) } : {}),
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

/**
 * Tamagui's built-in Button and Input skins read "generic" theme names (background, color,
 * border-color, ...). Our themes use the design system's names, so each generic points at one
 * of ours (no new colors). Without these Tamagui drops those styles and warns in development.
 */
const genericColors = {
  background: "surface1",
  "background-hover": "surface2",
  "background-press": "surface3",
  color: "text",
  "border-color": "border",
  "border-color-hover": "borderStrong",
  "border-color-press": "borderStrong",
  "border-color-focus": "accent",
  "outline-color": "accent",
  "placeholder-color": "textMuted",
  "shadow-color": "scrim",
};

/**
 * Tamagui's control size ladder (xs to xl) is written in token names ("sm", "base") that our
 * 4pt scale doesn't have, so every Button warned "references a missing token". Our components
 * set their own heights, padding and type, so the ladder is empty: the built-in "md" default
 * then resolves to no extra styles, silently (the same look as before, without the warnings).
 */
const sizing = { default: "md", sizes: {} };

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
      nativeFontFaces.display,
    ),
    ui: makeFont(fontFamilies.ui, fontWeight.regular, lineHeight.body, 0, nativeFontFaces.ui),
    review: makeFont(fontFamilies.review, fontWeight.regular, lineHeight.review),
    mono: makeFont(fontFamilies.mono, fontWeight.regular, lineHeight.body),
  },
  defaultFont: "ui",
  variables: genericColors,
  sizing,
});

export type AppTamaguiConfig = typeof tamaguiConfig;

declare module "tamagui" {
  // Tamagui's documented way to type the config; the empty extends is intentional.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppTamaguiConfig {}
}

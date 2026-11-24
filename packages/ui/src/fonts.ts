/**
 * Font family names. Each app loads the actual font files:
 * web with next/font/google, mobile with the @expo-google-fonts/* packages.
 */
export const fontFamilies = {
  fat: "Bagel Fat One",
  display: "Gabarito",
  ui: "Figtree",
  review: "Newsreader",
  mono: "JetBrains Mono",
} as const;

export type FontFamilyKey = keyof typeof fontFamilies;

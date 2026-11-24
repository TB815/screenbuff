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

/**
 * On phones each weight is its own font file, registered under its own name. Tamagui swaps
 * family + weight for that name (its font `face`), so text gets the real Medium/SemiBold file
 * instead of the phone faking it. The web loads variable fonts, so it only needs the family.
 * Only the weights the components use are listed; mobile loads exactly these files.
 */
export const nativeFontFaces = {
  ui: { 400: "Figtree", 500: "Figtree-Medium", 600: "Figtree-SemiBold" },
  // Headings are always bold, so plain "Gabarito" is the bold file.
  display: { 700: "Gabarito" },
} as const;

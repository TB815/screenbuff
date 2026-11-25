import { useTheme } from "tamagui";

/**
 * Turns a theme color name ("$accent") into the actual color string. Needed for SVG icons and
 * stars, which draw with a color value rather than a Tamagui style prop. Anything that isn't
 * a "$name" (a hex code, "transparent") is returned unchanged.
 */
export function useThemeColor(color: string): string {
  const theme = useTheme();
  if (!color.startsWith("$")) return color;
  const entry = (theme as unknown as Record<string, { val?: string } | undefined>)[color.slice(1)];
  return entry?.val ?? color;
}

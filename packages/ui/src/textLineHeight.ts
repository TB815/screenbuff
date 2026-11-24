/**
 * A line height in points, written as "Npx" on every platform.
 *
 * Tamagui reads a bare number as "times the font size", like CSS: on the web the browser
 * does that, and on phones Tamagui 3.3.3 multiplies it itself (nativeTextMetrics.ts
 * `fontSize * leading`). So a 64pt wordmark with lineHeight 67 became 4,288pt tall on
 * Android and pushed the rest of the screen out of view. "px" means exactly N points on both.
 */
export function textLineHeight(points: number): number {
  // Typed as number because Tamagui's lineHeight prop type doesn't list "Npx" strings,
  // though both the web and native style resolvers accept them.
  return `${points}px` as unknown as number;
}

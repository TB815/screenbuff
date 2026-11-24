import { isWeb } from "tamagui";

/**
 * A line height in points. React Native takes a plain number, but on the web Tamagui writes
 * the number as-is and CSS reads a bare number as "times the font size", so the web gets "px".
 */
export function textLineHeight(points: number): number {
  return (isWeb ? `${points}px` : points) as number;
}

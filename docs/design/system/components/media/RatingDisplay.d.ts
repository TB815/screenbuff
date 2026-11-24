import * as React from 'react';
export interface RatingDisplayProps {
  /** 0.5 to 5 in half steps (community averages may be any decimal). */
  value: number;
  /** Star size in px: 14 compact, 18 default, 24 hero. */
  size?: number;
  /** Trailing text, e.g. "12k ratings". */
  count?: string;
  /** Show the numeric value next to the stars. Recommended: rating never relies on colour alone. */
  showValue?: boolean;
  style?: React.CSSProperties;
}
export function RatingDisplay(props: RatingDisplayProps): JSX.Element;

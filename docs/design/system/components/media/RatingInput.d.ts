import * as React from 'react';
export interface RatingInputProps {
  /** 0 (unrated) or 0.5 to 5 in half steps. */
  value?: number;
  onChange?: (value: number) => void;
  /** Star size in px. Default 40 (comfortable by thumb). */
  size?: number;
  style?: React.CSSProperties;
}
export function RatingInput(props: RatingInputProps): JSX.Element;

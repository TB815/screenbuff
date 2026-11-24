import * as React from 'react';
export interface RatingHistogramProps {
  /** Ten counts, for 0.5 through 5.0 stars. */
  counts: number[];
  /** Bar area height in px. Default 88. */
  height?: number;
  style?: React.CSSProperties;
}
export function RatingHistogram(props: RatingHistogramProps): JSX.Element;

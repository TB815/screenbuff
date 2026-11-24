import * as React from 'react';
export interface DiaryRowProps {
  /** Day of month, e.g. "02". */
  day: string;
  /** Three-letter weekday. */
  weekday?: string;
  title: string;
  kind?: 'film' | 'tv';
  rating?: number;
  /** Shows the rewatch icon. */
  rewatch?: boolean;
  /** Shows the "has review" icon. */
  review?: boolean;
  /** Small Poster (width 36). */
  poster?: React.ReactNode;
  onClick?: () => void;
  style?: React.CSSProperties;
}
export function DiaryRow(props: DiaryRowProps): JSX.Element;

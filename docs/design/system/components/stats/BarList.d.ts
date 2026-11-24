import * as React from 'react';
export interface BarListProps {
  /** Sorted largest first; the first bar is marigold. */
  items: Array<{ label: string; value: number }>;
  style?: React.CSSProperties;
}
export function BarList(props: BarListProps): JSX.Element;

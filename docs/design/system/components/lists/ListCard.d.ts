import * as React from 'react';
/**
 * @startingPoint section="Lists" subtitle="List cards and diary rows" viewport="700x420"
 */
export interface ListCardProps {
  title: string;
  /** e.g. "by Dana". */
  by?: string;
  /** e.g. "12 titles". */
  count?: string;
  /** Up to 4 poster swatches, fanned. */
  posters?: Array<{ color: string }>;
  onClick?: () => void;
  style?: React.CSSProperties;
}
export function ListCard(props: ListCardProps): JSX.Element;

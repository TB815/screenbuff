import * as React from 'react';
export interface EmptyStateProps {
  /** One fat character drawn large and tilted: "0", "?", "5", "!". */
  glyph?: string;
  title: string;
  children?: React.ReactNode;
  /** Usually one primary Button. */
  action?: React.ReactNode;
  style?: React.CSSProperties;
}
export function EmptyState(props: EmptyStateProps): JSX.Element;

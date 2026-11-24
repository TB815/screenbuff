import * as React from 'react';
export interface ChipProps {
  selected?: boolean;
  /** Lucide icon name. */
  icon?: string;
  children?: React.ReactNode;
  onClick?: () => void;
  style?: React.CSSProperties;
}
export function Chip(props: ChipProps): JSX.Element;

import * as React from 'react';
export interface InputProps {
  /** Lucide icon name; use "search" for the search bar. */
  icon?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  style?: React.CSSProperties;
}
export function Input(props: InputProps): JSX.Element;

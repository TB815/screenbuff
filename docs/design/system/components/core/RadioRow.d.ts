import * as React from 'react';
export interface RadioRowProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  checked?: boolean;
  /** Called with true when the row is chosen. */
  onChange?: (checked: true) => void;
  style?: React.CSSProperties;
}
export function RadioRow(props: RadioRowProps): JSX.Element;

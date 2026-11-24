import * as React from 'react';
export interface SwitchProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  /** Row label shown to the left. */
  label?: React.ReactNode;
  style?: React.CSSProperties;
}
export function Switch(props: SwitchProps): JSX.Element;

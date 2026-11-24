import * as React from 'react';
export interface ToastProps {
  /** Lucide icon name. Default "check". */
  icon?: string;
  children?: React.ReactNode;
  /** Optional action label, e.g. "Undo". */
  action?: string;
  onAction?: () => void;
  style?: React.CSSProperties;
}
export function Toast(props: ToastProps): JSX.Element;

import * as React from 'react';
export interface DialogProps {
  open?: boolean;
  title?: string;
  onClose?: () => void;
  /** Max width in px. Default 480. */
  width?: number;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function Dialog(props: DialogProps): JSX.Element | null;

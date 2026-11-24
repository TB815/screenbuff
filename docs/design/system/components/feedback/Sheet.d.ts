import * as React from 'react';
/**
 * @startingPoint section="Feedback" subtitle="Sheets, toasts, coach marks, empty and loading states" viewport="700x640"
 */
export interface SheetProps {
  open?: boolean;
  title?: string;
  /** Shows the close button and makes the scrim dismiss. */
  onClose?: () => void;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function Sheet(props: SheetProps): JSX.Element | null;

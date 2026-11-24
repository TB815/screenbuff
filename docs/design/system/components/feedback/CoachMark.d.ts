import * as React from 'react';
export interface CoachMarkProps {
  /** One short line naming the feature. */
  title: string;
  /** One sentence, max two. */
  children?: React.ReactNode;
  /** Dismiss label. Default "Got it". */
  action?: string;
  onDismiss?: () => void;
  /** Which edge the pointer sits on. */
  arrow?: 'top' | 'bottom' | 'none';
  style?: React.CSSProperties;
}
export function CoachMark(props: CoachMarkProps): JSX.Element;

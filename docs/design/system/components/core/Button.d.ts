import * as React from 'react';
/**
 * @startingPoint section="Core" subtitle="Buttons, chips, stickers and form controls" viewport="700x520"
 */
export interface ButtonProps {
  /** primary = periwinkle, one per view. secondary = neutral fill. ghost = text only. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** md (44px) is the default and the minimum for touch. */
  size?: 'sm' | 'md' | 'lg';
  /** Lucide icon name shown before the label. */
  icon?: string;
  /** Stretch to container width. */
  full?: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
  onClick?: () => void;
  style?: React.CSSProperties;
}
export function Button(props: ButtonProps): JSX.Element;

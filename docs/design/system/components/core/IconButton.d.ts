import * as React from 'react';
export interface IconButtonProps {
  /** Lucide icon name. */
  icon: string;
  /** Required accessible label. */
  label: string;
  /** Toggled-on state (e.g. liked): tints periwinkle. */
  active?: boolean;
  /** Optional count shown beside the icon (likes, comments). */
  count?: number | string;
  /** Hit target in px. Default 44. */
  size?: number;
  onClick?: () => void;
  style?: React.CSSProperties;
}
export function IconButton(props: IconButtonProps): JSX.Element;

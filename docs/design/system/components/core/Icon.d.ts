import * as React from 'react';
export interface IconProps {
  /** Lucide icon name in kebab-case, e.g. "search", "bookmark-plus", "eye-off". */
  name: string;
  /** Pixel size. Default 20. */
  size?: number;
  color?: string;
  /** Accessible label; omit for decorative icons. */
  label?: string;
  style?: React.CSSProperties;
}
export function Icon(props: IconProps): JSX.Element;

import * as React from 'react';
export interface AvatarProps {
  /** Full name; used for initials and the accessible label. */
  name: string;
  src?: string;
  /** Diameter in px: 24, 32, 40 (default), 64, 88. */
  size?: number;
  style?: React.CSSProperties;
}
export function Avatar(props: AvatarProps): JSX.Element;

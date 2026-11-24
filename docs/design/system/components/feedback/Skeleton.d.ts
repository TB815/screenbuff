import * as React from 'react';
export interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  /** Draws a 2:3 poster block at the given width. */
  poster?: boolean;
  style?: React.CSSProperties;
}
export function Skeleton(props: SkeletonProps): JSX.Element;

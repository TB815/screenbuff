import * as React from 'react';
export interface BadgeProps {
  /** founding / supporter / verified are profile badges. imported marks a review brought in from another app. film / tv are the mono media-type tags. */
  kind?: 'founding' | 'supporter' | 'verified' | 'imported' | 'film' | 'tv';
  /** Overrides the default label, e.g. "TV · 3 SEASONS". */
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function Badge(props: BadgeProps): JSX.Element;

import * as React from 'react';
/**
 * @startingPoint section="Media" subtitle="Posters, ratings, review cards" viewport="700x620"
 */
export interface PosterProps {
  title: string;
  /** Always shown as a mono text tag in the bottom-left, so TV vs film never relies on colour. */
  kind?: 'film' | 'tv';
  /** Overrides the tag text, e.g. "TV · 3 SEASONS" or "FILM · 2026". */
  meta?: string;
  /** Placeholder poster background + ink, used when there is no src. */
  color?: string;
  ink?: string;
  /** sm 88 (grid), md 120 (row), lg 180 (hero). */
  size?: 'sm' | 'md' | 'lg';
  /** Explicit width in px; overrides size. Height is always 1.5x. */
  width?: number;
  /** Degrees; -2 to 2 on hero posters only. */
  tilt?: number;
  /** Real poster image. Without it a typographic placeholder is drawn. */
  src?: string;
  style?: React.CSSProperties;
}
export function Poster(props: PosterProps): JSX.Element;

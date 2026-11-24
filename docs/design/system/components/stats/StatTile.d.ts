import * as React from 'react';
/**
 * @startingPoint section="Stats" subtitle="Stat tiles, charts and Wrapped story cards" viewport="700x620"
 */
export interface StatTileProps {
  /** Short number or word, e.g. "214", "38h". */
  value: string;
  label: string;
  /** surface (default) is quiet; accent / sticker for one highlighted tile per row. */
  tone?: 'surface' | 'accent' | 'sticker';
  style?: React.CSSProperties;
}
export function StatTile(props: StatTileProps): JSX.Element;

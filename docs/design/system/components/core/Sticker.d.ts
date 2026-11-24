import * as React from 'react';
export interface StickerProps {
  /** Short lowercase phrase: "fan favorite", "hot take", "movies + tv". */
  children?: React.ReactNode;
  /** Rotation in degrees, between -6 and 6. Default 4. */
  tilt?: number;
  tone?: 'marigold' | 'accent';
  size?: 'sm' | 'md';
  style?: React.CSSProperties;
}
export function Sticker(props: StickerProps): JSX.Element;

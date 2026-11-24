import * as React from 'react';
export interface WrappedCardProps {
  /** Full-bleed panel colour. Alternate tones between panels. */
  tone?: 'accent' | 'sticker' | 'surface';
  /** Mono overline, e.g. "Your 2026". */
  overline?: string;
  /** The big fat value: a number or one or two words. */
  value?: string;
  /** One sentence under the value. */
  label?: string;
  /** Optional sticker in the top-right corner. */
  sticker?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function WrappedCard(props: WrappedCardProps): JSX.Element;

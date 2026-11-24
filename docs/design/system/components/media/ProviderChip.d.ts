import * as React from 'react';
export interface ProviderChipProps {
  /** Streaming service name. The square shows its initial until a real logo is supplied. */
  name: string;
  /** e.g. "Included", "Rent from $3.99", "Seasons 1 to 3". */
  note?: string;
  style?: React.CSSProperties;
}
export function ProviderChip(props: ProviderChipProps): JSX.Element;

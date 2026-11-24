import * as React from 'react';
export interface SegmentedControlProps {
  /** 2 to 4 short labels. */
  options: string[];
  value?: string;
  onChange?: (option: string) => void;
  style?: React.CSSProperties;
}
export function SegmentedControl(props: SegmentedControlProps): JSX.Element;

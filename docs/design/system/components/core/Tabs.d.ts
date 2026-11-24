import * as React from 'react';
export interface TabsProps {
  items: string[];
  value?: string;
  onChange?: (item: string) => void;
  style?: React.CSSProperties;
}
export function Tabs(props: TabsProps): JSX.Element;

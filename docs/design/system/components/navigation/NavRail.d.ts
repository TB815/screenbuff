import * as React from 'react';
export interface NavRailItem { id: string; icon: string; label: string; }
export interface NavRailProps {
  items: NavRailItem[];
  active?: string;
  onNav?: (id: string) => void;
  onLog?: () => void;
  style?: React.CSSProperties;
}
export function NavRail(props: NavRailProps): JSX.Element;

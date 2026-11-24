import * as React from 'react';
/**
 * @startingPoint section="Navigation" subtitle="Web top nav and tablet nav rail" viewport="700x420"
 */
export interface TopNavProps {
  /** Text links; the first is "home" and is where the wordmark goes. */
  items: string[];
  active?: string;
  onNav?: (item: string) => void;
  /** The always-available Log action. */
  onLog?: () => void;
  /** Signed-in user's name for the avatar. */
  user?: string;
  query?: string;
  onQuery?: (q: string) => void;
  style?: React.CSSProperties;
}
export function TopNav(props: TopNavProps): JSX.Element;

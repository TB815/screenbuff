import * as React from 'react';
/**
 * @startingPoint section="Social" subtitle="Feed items, profile header, follow button" viewport="700x620"
 */
export interface FeedItemProps {
  /** Display name of the person. */
  user: string;
  /** logged = watched + optional rating. reviewed = with review excerpt as children. ranked = Top5List as children. listed / liked. */
  verb?: 'logged' | 'reviewed' | 'ranked' | 'listed' | 'liked';
  /** Title, list name, or show. */
  title?: string;
  rating?: number;
  /** Relative time, e.g. "2h". */
  time?: string;
  /** Right-aligned thumbnail, usually a small Poster (width 56). */
  poster?: React.ReactNode;
  /** Extra content under the line: review excerpt, Top5List, poster strip. */
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function FeedItem(props: FeedItemProps): JSX.Element;

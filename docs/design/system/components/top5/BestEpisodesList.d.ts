import * as React from 'react';
export interface BestEpisode {
  title: string;
  code: string;
  /** Percent of all Top 5s for this show that include the episode (0 to 100). */
  share: number;
}
export interface BestEpisodesListProps {
  show?: string;
  /** Number of Top 5s counted, e.g. "8,214". */
  total?: string;
  episodes: BestEpisode[];
  style?: React.CSSProperties;
}
export function BestEpisodesList(props: BestEpisodesListProps): JSX.Element;

import * as React from 'react';
export interface Top5Episode {
  title: string;
  /** Season/episode code, e.g. "S2 E7". */
  code: string;
  /** Optional one-line note. */
  note?: string;
}
/**
 * @startingPoint section="Top 5" subtitle="Ranked Top 5 episodes, editor, and fan-ranked list" viewport="700x760"
 */
export interface Top5ListProps {
  /** Show title for the header. */
  show?: string;
  /** Owner's first name; omit for "Your top 5 episodes". */
  by?: string;
  /** Ranked 1 to 5, in order. */
  episodes: Top5Episode[];
  style?: React.CSSProperties;
}
export function Top5List(props: Top5ListProps): JSX.Element;

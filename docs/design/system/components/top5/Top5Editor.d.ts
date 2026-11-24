import * as React from 'react';
import { Top5Episode } from './Top5List';
export interface Top5EditorProps {
  /** 0 to 5 picked episodes, in rank order. */
  episodes: Top5Episode[];
  /** Called with the new ordered array after a move, remove, or note edit. */
  onChange?: (episodes: Top5Episode[]) => void;
  /** Called when the next empty slot is tapped; open the episode picker. */
  onAdd?: (slotIndex: number) => void;
  style?: React.CSSProperties;
}
export function Top5Editor(props: Top5EditorProps): JSX.Element;

import { useMemo, useRef } from "react";
import { PanResponder } from "react-native";
import { View } from "tamagui";
import { layout } from "../tokens";
import { Icon } from "./Icon";

/** Where a row dragged `dy` points from slot `from` lands, one slot per `step` points. */
export function dropIndex(from: number, dy: number, step: number, count: number): number {
  if (step <= 0 || count <= 0) return from;
  return Math.min(count - 1, Math.max(0, from + Math.round(dy / step)));
}

/** Like dropIndex, for rows of different heights (list entries with and without notes). */
export function dropIndexByHeight(
  from: number,
  dy: number,
  heights: readonly number[],
  gap: number,
): number {
  const step = dy < 0 ? -1 : 1;
  let left = Math.abs(dy);
  let to = from;
  // Each neighbour gives way once the drag is halfway past it.
  for (let i = from + step; i >= 0 && i < heights.length; i += step) {
    const size = (heights[i] ?? 0) + gap;
    if (left < size / 2) break;
    left -= size;
    to = i;
  }
  return to;
}

/** Moves the item at `from` to `to`, shifting the ones between. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/**
 * Phones only: a grip to press and drag a row up or down (Top 5 picks, list entries). Screen
 * readers skip it; the Move up and Move down buttons do the same job for them (and on the web).
 */
export function DragHandle({
  onMove,
  onDrop,
  testID,
}: {
  onMove(dy: number): void;
  onDrop(dy: number): void;
  testID: string;
}) {
  // The responder is made once, so it reads the latest callbacks through a ref.
  const latest = useRef({ onMove, onDrop });
  latest.current = { onMove, onDrop };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Keep the drag even if the sheet's scroll view wants the gesture.
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_e, g) => latest.current.onMove(g.dy),
        onPanResponderRelease: (_e, g) => latest.current.onDrop(g.dy),
        onPanResponderTerminate: () => latest.current.onDrop(0),
      }),
    [],
  );
  return (
    <View
      testID={testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      width={28}
      height={layout.tapMin}
      alignItems="center"
      justifyContent="center"
      {...responder.panHandlers}
    >
      <Icon name="grip-vertical" size={20} color="$textMuted" />
    </View>
  );
}

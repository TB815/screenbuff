import { useMemo, useRef, useState } from "react";
import { PanResponder, Platform } from "react-native";
import { Button as TamaguiButton, Input, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { RankNumeral } from "./RankNumeral";

export interface Top5EditorEpisode {
  id: number;
  title: string;
  code: string;
  note: string | null;
}

export interface Top5EditorProps {
  /** 0 to 5 picked episodes, in rank order. */
  episodes: Top5EditorEpisode[];
  onChange(next: Top5EditorEpisode[]): void;
  /** Called when the next empty slot is pressed: open the episode picker. */
  onAdd(): void;
}

const SLOTS = 5;
export const NOTE_MAX = 140;

const emptyFrame = {
  testID: "top5-empty-slot",
  minHeight: 60,
  paddingHorizontal: 12,
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  borderWidth: 1,
  borderStyle: "dashed",
  borderColor: "$borderStrong",
  borderRadius: radius.md,
} as const;

/** Where a pick dragged `dy` points from slot `from` lands, one slot per `step` points. */
export function dropIndex(from: number, dy: number, step: number, count: number): number {
  if (step <= 0 || count <= 0) return from;
  return Math.min(count - 1, Math.max(0, from + Math.round(dy / step)));
}

/** Moves the pick at `from` to `to`, shifting the ones between. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/**
 * Phones only: a grip to press and drag a pick up or down. Screen readers skip it; the Move up
 * and Move down buttons do the same job for them (and on the web).
 */
function DragHandle({ onMove, onDrop }: { onMove(dy: number): void; onDrop(dy: number): void }) {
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
      testID="top5-drag-handle"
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

/**
 * The edit view of a Top 5: five numbered slots, reorder with up and down (and, on phones, by
 * dragging the grip), optional note per pick.
 */
export function Top5Editor({ episodes, onChange, onAdd }: Top5EditorProps) {
  const native = Platform.OS !== "web";
  const [drag, setDrag] = useState<{ index: number; dy: number } | null>(null);
  // One row's height plus the gap, measured from the first pick.
  const step = useRef(76);
  const drop = (i: number, dy: number) => {
    setDrag(null);
    const to = dropIndex(i, dy, step.current, episodes.length);
    if (to !== i) onChange(moveTo(episodes, i, to));
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= episodes.length) return;
    const next = episodes.slice();
    [next[i], next[j]] = [next[j] as Top5EditorEpisode, next[i] as Top5EditorEpisode];
    onChange(next);
  };
  const remove = (i: number) => onChange(episodes.filter((_, k) => k !== i));
  const setNote = (i: number, note: string) =>
    onChange(episodes.map((e, k) => (k === i ? { ...e, note } : e)));

  return (
    <YStack gap={8}>
      {Array.from({ length: SLOTS }, (_, i) => {
        const ep = episodes[i];
        if (!ep) {
          const next = i === episodes.length;
          const slot = (
            <>
              <RankNumeral rank={i + 1} size={40} empty label={false} />
              <Text
                flex={1}
                color="$textMuted"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.body}
                lineHeight={textLineHeight(20)}
                fontWeight={fontWeight.medium}
              >
                {next ? `Pick your number ${i + 1}` : ""}
              </Text>
              {next ? <Icon name="plus" size={20} color="$textMuted" /> : null}
            </>
          );
          return next ? (
            <TamaguiButton
              key={`empty-${i}`}
              role="button"
              aria-label={`Pick your number ${i + 1}`}
              onPress={onAdd}
              backgroundColor="transparent"
              cursor="pointer"
              {...focusRing}
              {...emptyFrame}
            >
              {slot}
            </TamaguiButton>
          ) : (
            <View key={`empty-${i}`} aria-hidden {...emptyFrame}>
              {slot}
            </View>
          );
        }
        const note = ep.note ?? "";
        const dragging = drag?.index === i;
        return (
          <XStack
            key={ep.id}
            onLayout={i === 0 ? (e) => (step.current = e.nativeEvent.layout.height + 8) : undefined}
            zIndex={dragging ? 1 : 0}
            opacity={dragging ? 0.9 : 1}
            transform={dragging ? [{ translateY: drag.dy }] : undefined}
            alignItems="center"
            gap={10}
            paddingVertical={8}
            paddingLeft={native ? 0 : 10}
            paddingRight={2}
            borderRadius={radius.md}
            backgroundColor="$surface2"
          >
            {native ? (
              <DragHandle onMove={(dy) => setDrag({ index: i, dy })} onDrop={(dy) => drop(i, dy)} />
            ) : null}
            <RankNumeral rank={i + 1} size={40} label={false} />
            <YStack flex={1} minWidth={0}>
              <Text
                numberOfLines={1}
                color="$text"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.body}
                lineHeight={textLineHeight(20)}
                fontWeight={fontWeight.semibold}
              >
                {ep.title}
              </Text>
              <Text
                color="$textMuted"
                fontFamily={fontFamilies.mono}
                fontSize={11}
                lineHeight={textLineHeight(14)}
                marginTop={2}
              >
                {ep.code}
              </Text>
              <XStack alignItems="center" gap={8}>
                <Input
                  role="textbox"
                  aria-label={`Note for ${ep.title}`}
                  value={note}
                  onChangeText={(v: string) => setNote(i, v.slice(0, NOTE_MAX))}
                  maxLength={NOTE_MAX}
                  placeholder="Add a note (optional)"
                  placeholderTextColor="$textMuted"
                  flex={1}
                  minWidth={0}
                  height={layout.tapMin}
                  paddingHorizontal={0}
                  borderWidth={0}
                  backgroundColor="transparent"
                  color="$textSoft"
                  fontFamily={fontFamilies.review}
                  fontStyle="italic"
                  fontSize={fontSize.reviewSm}
                />
                <Text
                  color="$textMuted"
                  fontFamily={fontFamilies.mono}
                  fontSize={fontSize.label}
                  lineHeight={textLineHeight(14)}
                >
                  {`${note.length}/${NOTE_MAX}`}
                </Text>
              </XStack>
            </YStack>
            <XStack alignItems="center">
              {i > 0 ? (
                <IconButton
                  icon="chevron-up"
                  label={`Move ${ep.title} up`}
                  onPress={() => move(i, -1)}
                />
              ) : (
                <View width={layout.tapMin} />
              )}
              {i < episodes.length - 1 ? (
                <IconButton
                  icon="chevron-down"
                  label={`Move ${ep.title} down`}
                  onPress={() => move(i, 1)}
                />
              ) : (
                <View width={layout.tapMin} />
              )}
              <IconButton icon="x" label={`Remove ${ep.title}`} onPress={() => remove(i)} />
            </XStack>
          </XStack>
        );
      })}
    </YStack>
  );
}

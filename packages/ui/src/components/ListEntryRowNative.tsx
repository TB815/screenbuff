import { Pressable } from "react-native";
import { XStack, YStack } from "tamagui";
import { layout, radius } from "../tokens";
import { DragHandle } from "./DragHandle";
import { EditNoteButton, EntryControls, EntryNotes, EntryTitle, EntryYear } from "./ListEntryParts";
import type { ListEntryRowProps } from "./ListEntryRow";
import { MiniPoster } from "./MiniPoster";
import { RankNumeral } from "./RankNumeral";

/** ListEntryRow on phones: the controls get a line of their own, so the title keeps the width. */
export function ListEntryRowNative({
  rank,
  title,
  kind,
  imageUrl,
  year,
  note,
  notes,
  addedBy,
  onPressTitle,
  editable,
  onMoveUp,
  onMoveDown,
  moveDisabled,
  onRemove,
  onEditNote,
  onDragMove,
  onDragEnd,
  dragOffset,
}: ListEntryRowProps) {
  const dragging = dragOffset != null;
  const draggable = editable && onDragEnd;
  return (
    <YStack
      role="listitem"
      paddingVertical={8}
      paddingLeft={draggable ? 0 : 10}
      paddingRight={10}
      borderRadius={radius.md}
      backgroundColor="$surface2"
      zIndex={dragging ? 1 : 0}
      opacity={dragging ? 0.9 : 1}
      transform={dragging ? [{ translateY: dragOffset }] : undefined}
    >
      <XStack alignItems="center" gap={10}>
        {draggable ? (
          <DragHandle
            testID="list-entry-drag-handle"
            onMove={(dy) => onDragMove?.(dy)}
            onDrop={onDragEnd}
          />
        ) : null}
        {rank != null ? <RankNumeral rank={rank} size={40} /> : null}
        <Pressable
          role={onPressTitle ? "link" : undefined}
          aria-label={onPressTitle ? title : undefined}
          disabled={!onPressTitle}
          onPress={onPressTitle}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            minHeight: layout.tapMin,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <MiniPoster url={imageUrl} letter={title} />
          <YStack flex={1} minWidth={0} gap={2}>
            <EntryTitle title={title} kind={kind} />
            <EntryYear year={year} />
          </YStack>
        </Pressable>
      </XStack>
      {note || notes?.lines.length || addedBy ? (
        <YStack gap={2} paddingTop={6} paddingLeft={draggable ? 10 : 0}>
          <EntryNotes note={note} notes={notes} addedBy={addedBy} />
        </YStack>
      ) : null}
      {editable ? (
        <XStack
          testID="list-entry-controls"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          paddingLeft={draggable ? 10 : 0}
        >
          <EditNoteButton title={title} note={note} onEditNote={onEditNote} />
          <XStack marginLeft="auto">
            <EntryControls
              title={title}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
              moveDisabled={moveDisabled}
              onRemove={onRemove}
            />
          </XStack>
        </XStack>
      ) : null}
    </YStack>
  );
}

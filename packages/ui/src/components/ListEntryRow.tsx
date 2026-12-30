import { Platform } from "react-native";
import { XStack, YStack } from "tamagui";
import { radius } from "../tokens";
import type { HeldNotes } from "./HeldNote";
import { EditNoteButton, EntryControls, EntryNotes, EntryTitle, EntryYear } from "./ListEntryParts";
import { ListEntryRowNative } from "./ListEntryRowNative";
import { MiniPoster } from "./MiniPoster";
import { RankNumeral } from "./RankNumeral";

export interface ListEntryRowProps {
  /** Shown as a big number for ranked lists. */
  rank?: number;
  title: string;
  kind: "film" | "tv";
  imageUrl?: string | null;
  /** e.g. "2019". */
  year?: string;
  /** The list owner's note on this title. */
  note: string | null;
  /** For a note of your own that others can't see (heldNotes in @screenbuff/db). */
  notes?: HeldNotes;
  /** Who added it, without the @ (collaborative lists show "added by @name"). */
  addedBy?: string | null;
  /** The title's page: makes the title a link on the web. */
  href?: string;
  /** What pressing the title does on phones, which have no address bar. */
  onPressTitle?: () => void;
  /** Owner view: shows the controls. */
  editable: boolean;
  /** Leave out on the first row. */
  onMoveUp?: () => void;
  /** Leave out on the last row. */
  onMoveDown?: () => void;
  /** Holds the move buttons while a move is being saved. */
  moveDisabled?: boolean;
  onRemove?: () => void;
  onEditNote?: () => void;
  /** Phones: the drag reports how far the row has moved, and where it was let go. Lists wire these like Top5Editor. */
  onDragMove?: (dy: number) => void;
  onDragEnd?: (dy: number) => void;
  /** How far to shift the row while it is being dragged (the list owns this). */
  dragOffset?: number;
}

/**
 * One title in a list: poster, title, the owner's note, and (for the owner) reorder, remove and
 * edit-note controls. On the web it is all one line; phones are too narrow for that.
 */
export function ListEntryRow(props: ListEntryRowProps) {
  if (Platform.OS !== "web") return <ListEntryRowNative {...props} />;
  const { rank, title, imageUrl, editable, dragOffset } = props;
  const dragging = dragOffset != null;
  return (
    <XStack
      role="listitem"
      alignItems="center"
      gap={10}
      paddingVertical={8}
      paddingLeft={10}
      paddingRight={2}
      borderRadius={radius.md}
      backgroundColor="$surface2"
      zIndex={dragging ? 1 : 0}
      opacity={dragging ? 0.9 : 1}
      transform={dragging ? [{ translateY: dragOffset }] : undefined}
    >
      {rank != null ? <RankNumeral rank={rank} size={40} /> : null}
      <MiniPoster url={imageUrl} letter={title} />
      <YStack flex={1} minWidth={0} gap={2}>
        <EntryTitle
          title={title}
          kind={props.kind}
          href={props.href}
          onPressTitle={props.onPressTitle}
        />
        <EntryYear year={props.year} />
        <EntryNotes note={props.note} notes={props.notes} addedBy={props.addedBy} />
        {editable ? (
          <EditNoteButton title={title} note={props.note} onEditNote={props.onEditNote} />
        ) : null}
      </YStack>
      {editable ? (
        <EntryControls
          title={title}
          onMoveUp={props.onMoveUp}
          onMoveDown={props.onMoveDown}
          moveDisabled={props.moveDisabled}
          onRemove={props.onRemove}
        />
      ) : null}
    </XStack>
  );
}

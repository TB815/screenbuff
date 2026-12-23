import { imageUrl } from "@screenbuff/catalog";
import {
  addSearchResultToList,
  heldFormNotes,
  heldFormText,
  heldNotes,
  listErrorCopy,
  moveEntry,
  removeFromList,
  reorderList,
  setListNote,
  titleKey,
  yearOf,
  type ListEntry,
} from "@screenbuff/db";
import { dropIndexByHeight, EmptyState, ListEntryRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { titleLink } from "../../lib/titleLink";
import { ErrorText } from "../ErrorText";
import { AddTitleSearch } from "./AddTitleSearch";
import { NoteSheet } from "./NoteSheet";

const ROW_GAP = 8;

/**
 * The titles on a list, numbered when it is ranked. People who can edit it (the owner and accepted
 * collaborators) also get search to add titles, dragging, up and down buttons, notes and remove.
 */
export function ListEditor({
  listId,
  entries,
  ranked,
  collaborative,
  canEdit,
  onNoteSaved,
  reload,
}: {
  listId: number;
  entries: ListEntry[];
  ranked: boolean;
  collaborative: boolean;
  canEdit: boolean;
  /** Shows a note that was just saved (null: cleared), before the reload. */
  onNoteSaved: (titleId: number, note: string | null) => void;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  // Moves show straight away; the server's order replaces this after each reload.
  const [order, setOrder] = useState(entries);
  const [noteFor, setNoteFor] = useState<ListEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Held until the saved list is back, so an older order can't land on top of a newer move.
  const [moving, setMoving] = useState(false);
  const [drag, setDrag] = useState<{ id: number; dy: number } | null>(null);
  // Each row's height by title id: rows with notes are taller.
  const heights = useRef(new Map<number, number>());

  useEffect(() => setOrder(entries), [entries]);

  const inList = useMemo(() => new Set(order.map((e) => titleKey(e.title))), [order]);

  async function run(change: () => Promise<void>) {
    setError(null);
    try {
      await change();
    } catch (e) {
      setError(listErrorCopy(e));
    }
    await reload();
  }

  function move(from: number, to: number) {
    if (moving || from === to) return;
    const before = order;
    const ids = moveEntry(
      before.map((e) => e.title.id),
      from,
      to,
    );
    setOrder(ids.map((id) => before.find((e) => e.title.id === id)!));
    setMoving(true);
    void run(async () => {
      try {
        await reorderList(supabase(), listId, ids);
      } catch (e) {
        setOrder(before);
        throw e;
      }
    }).finally(() => setMoving(false));
  }

  function drop(from: number, dy: number) {
    setDrag(null);
    const rows = order.map((e) => heights.current.get(e.title.id) ?? 0);
    move(from, dropIndexByHeight(from, dy, rows, ROW_GAP));
  }

  return (
    <YStack gap={20}>
      {canEdit ? (
        <AddTitleSearch
          inList={inList}
          onAdd={async (result) => {
            // The search box shows what went wrong, next to what was pressed.
            try {
              await addSearchResultToList(supabase(), listId, result);
            } finally {
              void reload();
            }
          }}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      {order.length === 0 ? (
        <EmptyState title="Nothing on this list yet">
          {canEdit ? "Search above to add movies and shows." : null}
        </EmptyState>
      ) : (
        <YStack role="list" aria-label="Titles in this list" gap={ROW_GAP}>
          {order.map((e, i) => {
            const { title } = e;
            const year = yearOf(title.release_date);
            const dragging = drag?.id === title.id;
            return (
              <YStack
                key={title.id}
                zIndex={dragging ? 1 : 0}
                onLayout={(event) => {
                  heights.current.set(title.id, event.nativeEvent.layout.height);
                }}
              >
                <ListEntryRow
                  rank={ranked ? i + 1 : undefined}
                  title={title.name}
                  kind={title.media_type === "tv" ? "tv" : "film"}
                  imageUrl={imageUrl(title.poster_path, "w185")}
                  year={year ? String(year) : undefined}
                  href={titleLink(title)}
                  onPressTitle={() => router.push(titleLink(title))}
                  note={e.note}
                  notes={heldNotes(e.held)}
                  addedBy={collaborative ? e.addedBy : null}
                  editable={canEdit}
                  onMoveUp={i > 0 ? () => move(i, i - 1) : undefined}
                  onMoveDown={i < order.length - 1 ? () => move(i, i + 1) : undefined}
                  moveDisabled={moving}
                  onDragMove={(dy) => {
                    if (!moving) setDrag({ id: title.id, dy });
                  }}
                  onDragEnd={(dy) => drop(i, dy)}
                  dragOffset={dragging ? drag.dy : undefined}
                  onRemove={() => void run(() => removeFromList(supabase(), listId, title.id))}
                  onEditNote={() => setNoteFor(e)}
                />
              </YStack>
            );
          })}
        </YStack>
      )}
      {noteFor ? (
        <NoteSheet
          title={noteFor.title.name}
          initial={heldFormText(noteFor.note, noteFor.held)}
          notes={heldFormNotes(noteFor.held)}
          onClose={() => setNoteFor(null)}
          onSave={async (note) => {
            await setListNote(supabase(), listId, noteFor.title.id, note);
            setNoteFor(null);
            onNoteSaved(noteFor.title.id, note);
            void reload();
          }}
        />
      ) : null}
    </YStack>
  );
}

"use client";

import { imageUrl, titlePath } from "@screenbuff/catalog";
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
import { Body, EmptyState, ListEntryRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { AddTitleSearch } from "./AddTitleSearch";
import { NoteDialog } from "./NoteDialog";

/**
 * The titles on a list, numbered when it is ranked. People who can edit it (the owner and
 * accepted collaborators) also get search to add titles, up and down buttons, notes and remove.
 */
export function ListEditor({
  listId,
  entries,
  ranked,
  collaborative,
  canEdit,
}: {
  listId: number;
  entries: ListEntry[];
  ranked: boolean;
  collaborative: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  // Moves show straight away; the server's order replaces this after each refresh.
  const [order, setOrder] = useState(entries);
  const [noteFor, setNoteFor] = useState<ListEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [moving, setMoving] = useState(false);
  // Moves also wait for the refreshed list, so an older order can't land on top of a newer move.
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());

  useEffect(() => setOrder(entries), [entries]);

  const inList = useMemo(() => new Set(order.map((e) => titleKey(e.title))), [order]);

  async function run(change: () => Promise<void>) {
    setError(null);
    try {
      await change();
    } catch (e) {
      setError(listErrorCopy(e));
    } finally {
      refresh();
    }
  }

  function move(from: number, to: number) {
    if (moving || refreshing) return;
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
        await reorderList(createClient(), listId, ids);
      } catch (e) {
        setOrder(before);
        throw e;
      }
    }).finally(() => setMoving(false));
  }

  return (
    <YStack gap={20}>
      {canEdit ? (
        <AddTitleSearch
          inList={inList}
          onAdd={async (result) => {
            // The search box shows what went wrong, next to what was pressed.
            try {
              await addSearchResultToList(createClient(), listId, result);
            } finally {
              refresh();
            }
          }}
        />
      ) : null}
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      {order.length === 0 ? (
        <EmptyState title="Nothing on this list yet">
          {canEdit ? "Search above to add movies and shows." : null}
        </EmptyState>
      ) : (
        <YStack role="list" aria-label="Titles in this list" gap={8}>
          {order.map((e, i) => {
            const tv = e.title.media_type === "tv";
            const year = yearOf(e.title.release_date);
            return (
              <ListEntryRow
                key={e.title.id}
                rank={ranked ? i + 1 : undefined}
                title={e.title.name}
                kind={tv ? "tv" : "film"}
                imageUrl={imageUrl(e.title.poster_path, "w185")}
                year={year ? String(year) : undefined}
                href={titlePath({
                  media_type: tv ? "tv" : "movie",
                  tmdb_id: e.title.tmdb_id,
                  name: e.title.name,
                })}
                note={e.note}
                notes={heldNotes(e.held)}
                addedBy={collaborative ? e.addedBy : null}
                editable={canEdit}
                onMoveUp={i > 0 ? () => move(i, i - 1) : undefined}
                onMoveDown={i < order.length - 1 ? () => move(i, i + 1) : undefined}
                moveDisabled={moving || refreshing}
                onRemove={() => void run(() => removeFromList(createClient(), listId, e.title.id))}
                onEditNote={() => setNoteFor(e)}
              />
            );
          })}
        </YStack>
      )}
      {noteFor ? (
        <NoteDialog
          title={noteFor.title.name}
          initial={heldFormText(noteFor.note, noteFor.held)}
          notes={heldFormNotes(noteFor.held)}
          onClose={() => setNoteFor(null)}
          onSave={async (note) => {
            await setListNote(createClient(), listId, noteFor.title.id, note);
            setNoteFor(null);
            refresh();
          }}
        />
      ) : null}
    </YStack>
  );
}

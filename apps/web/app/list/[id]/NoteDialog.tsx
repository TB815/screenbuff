"use client";

import { type HeldNotes, LIST_ERROR_COPY, LIST_NOTE_MAX, listErrorCopy } from "@screenbuff/db";
import { Body, Button, CountedTextArea, HeldNote, Sheet } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";

/** Writes or changes the note on one title in a list. An empty note removes it. */
export function NoteDialog({
  title,
  initial,
  notes,
  onSave,
  onClose,
}: {
  title: string;
  /** The note as it is, including one of yours that others can't see. */
  initial: string;
  /** What to say about it while it is unchanged (heldFormNotes). */
  notes: HeldNotes;
  /** Reject to keep the dialog open with an error. */
  onSave: (note: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    // Nothing to save. Saving a blank anyway would erase a friend's note that is being checked, which
    // only they can see.
    if (text.trim() === initial.trim()) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(text.trim() || null);
    } catch (e) {
      setError(listErrorCopy(e, "We couldn't save the note. Try again."));
      setBusy(false);
    }
  }

  return (
    <Sheet open title={`Note for ${title}`} onClose={onClose}>
      <YStack gap={12} paddingTop={8}>
        <CountedTextArea
          label="Note"
          value={text}
          onChange={setText}
          rows={4}
          review
          maxLength={LIST_NOTE_MAX}
          limitCopy={LIST_ERROR_COPY.note_too_long}
        />
        {text === initial ? <HeldNote notes={notes} /> : null}
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        <Button label="Save note" loading={busy} onPress={() => void save()} />
        <Button label="Cancel" variant="secondary" onPress={onClose} />
      </YStack>
    </Sheet>
  );
}

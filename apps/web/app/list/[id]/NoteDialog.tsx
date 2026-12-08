"use client";

import { LIST_ERROR_COPY, LIST_NOTE_MAX, ListError, listErrorCopy } from "@screenbuff/db";
import { Body, Button, Sheet } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { CountedTextArea } from "../../components/CountedTextArea";

/** Writes or changes the note on one title in a list. An empty note removes it. */
export function NoteDialog({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  initial: string | null;
  /** Reject to keep the dialog open with an error. */
  onSave: (note: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(text.trim() || null);
    } catch (e) {
      setError(e instanceof ListError ? listErrorCopy(e) : "We couldn't save the note. Try again.");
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

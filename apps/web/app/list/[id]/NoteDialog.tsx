"use client";

import { Body, Button, Sheet, TextArea } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";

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
  const [failed, setFailed] = useState(false);

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      await onSave(text.trim() || null);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Sheet open title={`Note for ${title}`} onClose={onClose}>
      <YStack gap={12} paddingTop={8}>
        <TextArea label="Note" value={text} onChange={setText} rows={4} review />
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t save the note. Try again.
          </Body>
        ) : null}
        <Button label="Save note" loading={busy} onPress={() => void save()} />
        <Button label="Cancel" variant="secondary" onPress={onClose} />
      </YStack>
    </Sheet>
  );
}

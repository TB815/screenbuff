"use client";

import { Body, Button, Sheet } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";

/** "Delete this list?" with Delete list and Cancel. */
export function DeleteListDialog({
  name,
  onDelete,
  onClose,
}: {
  name: string;
  /** Reject to keep the dialog open with an error. */
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm() {
    setBusy(true);
    setFailed(false);
    try {
      await onDelete();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Sheet open title="Delete this list?" onClose={onClose}>
      <YStack gap={12} paddingTop={8}>
        <Body color="$textSoft">
          {`“${name}”, its likes and its comments go for good. This can't be undone.`}
        </Body>
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t delete the list. Try again.
          </Body>
        ) : null}
        <Button label="Delete list" loading={busy} onPress={() => void confirm()} />
        <Button label="Cancel" variant="secondary" onPress={onClose} />
      </YStack>
    </Sheet>
  );
}

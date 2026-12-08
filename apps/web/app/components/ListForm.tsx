"use client";

import {
  LIST_DESCRIPTION_MAX,
  LIST_ERROR_COPY,
  ListError,
  listErrorCopy,
  LIST_NAME_MAX,
  validateListName,
  type ListInput,
} from "@screenbuff/db";
import { Body, Button, Switch, TextField } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { CountedTextArea } from "./CountedTextArea";

/** A list's name, description and switches. Used by New list and Edit list. */
export function ListForm({
  initial,
  submitLabel,
  failedCopy,
  onSubmit,
}: {
  initial: ListInput;
  submitLabel: string;
  /** Shown when saving fails for no reason we know. */
  failedCopy: string;
  /** Reject to show an error and let them try again. */
  onSubmit: (input: ListInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? "");
  const [ranked, setRanked] = useState(initial.ranked);
  const [collaborative, setCollaborative] = useState(initial.collaborative);
  const [nameError, setNameError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const check = validateListName(name);
    if (!check.ok) {
      setNameError(
        check.reason === "empty"
          ? "Give your list a name."
          : `Keep the name to ${LIST_NAME_MAX} characters.`,
      );
      return;
    }
    setNameError(undefined);
    setError(null);
    setBusy(true);
    try {
      await onSubmit({
        name: check.value,
        description: description.trim() || null,
        ranked,
        collaborative,
      });
    } catch (e) {
      setError(e instanceof ListError ? listErrorCopy(e) : failedCopy);
      setBusy(false);
    }
  }

  return (
    <YStack gap={24}>
      <TextField label="Name" value={name} onChangeText={setName} error={nameError} />
      <YStack gap={6}>
        <Body color="$textSoft" fontSize={14} fontWeight="500">
          Description (optional)
        </Body>
        <CountedTextArea
          label="Description (optional)"
          value={description}
          onChange={setDescription}
          rows={3}
          maxLength={LIST_DESCRIPTION_MAX}
          limitCopy={LIST_ERROR_COPY.description_too_long}
        />
      </YStack>
      <YStack>
        <Switch label="Ranked" checked={ranked} onChange={setRanked} />
        <Switch
          label="Friends can add to this list"
          checked={collaborative}
          onChange={setCollaborative}
        />
      </YStack>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      <YStack alignSelf="flex-start">
        <Button label={submitLabel} loading={busy} onPress={() => void submit()} />
      </YStack>
    </YStack>
  );
}

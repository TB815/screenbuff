import { useState } from "react";
import { Text, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";
import { CountedTextArea, FieldCounter } from "./CountedTextArea";
import { TextField } from "./TextField";

export const IDEA_TITLE_MAX = 80;
export const IDEA_DETAILS_MAX = 1000;

export interface IdeaFormProps {
  /** Gets trimmed text. Resolve when saved (the form clears); reject to keep the text. */
  onSubmit: (title: string, details: string | null) => Promise<void>;
  /** Why the last try failed (ideaErrorCopy in @screenbuff/db). */
  error?: string | null;
}

/** Suggest an idea: a short title and optional details, each with a counter. */
export function IdeaForm({ onSubmit, error }: IdeaFormProps) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const ready =
    title.trim() !== "" && title.length <= IDEA_TITLE_MAX && details.length <= IDEA_DETAILS_MAX;

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await onSubmit(title.trim(), details.trim() || null);
      setTitle("");
      setDetails("");
    } catch {
      // Keep what was typed; the caller shows the error.
    } finally {
      setBusy(false);
    }
  }

  return (
    <YStack gap={16}>
      <YStack gap={6}>
        <TextField
          label="Idea"
          value={title}
          onChangeText={setTitle}
          maxLength={IDEA_TITLE_MAX}
          testID="idea-title"
        />
        <FieldCounter
          length={title.length}
          max={IDEA_TITLE_MAX}
          limitCopy="Ideas can be up to 80 characters."
        />
      </YStack>
      <YStack gap={6}>
        <Text
          color="$textSoft"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          fontWeight={fontWeight.medium}
        >
          Details
        </Text>
        <CountedTextArea
          label="Details"
          value={details}
          onChange={setDetails}
          maxLength={IDEA_DETAILS_MAX}
          limitCopy="Details can be up to 1,000 characters."
          testID="idea-details"
        />
      </YStack>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      <Button
        label="Suggest an idea"
        onPress={() => void submit()}
        loading={busy}
        disabled={!ready}
        testID="idea-submit"
      />
    </YStack>
  );
}

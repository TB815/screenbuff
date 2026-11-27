import { useState } from "react";
import { Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize } from "../tokens";
import { Button } from "./Button";
import { TextArea } from "./TextArea";

export const COMMENT_MAX = 1000;

export interface CommentComposerProps {
  /** Resolve when posted (the field clears); reject to keep the text so it can be retried. */
  onSubmit(body: string): Promise<void>;
  placeholder?: string;
}

/** A comment box with a 1,000-character counter and a Post button. */
export function CommentComposer({
  onSubmit,
  placeholder = "Add a comment",
}: CommentComposerProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const body = text.trim();
  const over = text.length > COMMENT_MAX;
  const submit = async () => {
    if (!body || over || busy) return;
    setBusy(true);
    try {
      await onSubmit(body);
      setText("");
    } catch {
      // Keep what was typed; the caller shows the error.
    } finally {
      setBusy(false);
    }
  };
  return (
    <YStack gap={8}>
      <TextArea
        label="Write a comment"
        value={text}
        onChange={setText}
        placeholder={placeholder}
        rows={3}
      />
      <XStack alignItems="center" justifyContent="space-between" gap={12}>
        <Text
          color={over ? "$danger" : "$textMuted"}
          fontFamily={fontFamilies.mono}
          fontSize={fontSize.caption}
          lineHeight={textLineHeight(16)}
        >
          {`${text.length}/${COMMENT_MAX}`}
        </Text>
        <Button label="Post" onPress={submit} loading={busy} disabled={!body || over} />
      </XStack>
    </YStack>
  );
}

"use client";

import { Body, TextArea, type TextAreaProps } from "@screenbuff/ui";
import { YStack } from "tamagui";

/** A text box that stops at `maxLength`, with a "12/280" counter and, at the limit, why it stopped. */
export function CountedTextArea({
  limitCopy,
  ...props
}: TextAreaProps & { maxLength: number; limitCopy: string }) {
  const full = props.value.length >= props.maxLength;
  return (
    <YStack gap={6}>
      <TextArea {...props} />
      <Body color="$textMuted" fontSize={12}>
        {`${props.value.length}/${props.maxLength}`}
      </Body>
      {full ? (
        <Body role="status" color="$textMuted" fontSize={13}>
          {limitCopy}
        </Body>
      ) : null}
    </YStack>
  );
}

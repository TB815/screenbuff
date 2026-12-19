import { YStack } from "tamagui";
import { Body } from "./Body";
import { TextArea, type TextAreaProps } from "./TextArea";

export type CountedTextAreaProps = TextAreaProps & {
  maxLength: number;
  /** Shown once it is full. */
  limitCopy: string;
};

/** The "12/280" line under a counted field and, once it is full, why it stopped. */
export function FieldCounter({
  length,
  max,
  limitCopy,
}: {
  length: number;
  max: number;
  limitCopy: string;
}) {
  return (
    <>
      <Body color="$textMuted" fontSize={12}>
        {`${length}/${max}`}
      </Body>
      {length >= max ? (
        <Body role="status" color="$textMuted" fontSize={13}>
          {limitCopy}
        </Body>
      ) : null}
    </>
  );
}

/** A text box that stops at `maxLength`, with a "12/280" counter and, at the limit, why it stopped. */
export function CountedTextArea({ limitCopy, ...props }: CountedTextAreaProps) {
  return (
    <YStack gap={6}>
      <TextArea {...props} />
      <FieldCounter length={props.value.length} max={props.maxLength} limitCopy={limitCopy} />
    </YStack>
  );
}

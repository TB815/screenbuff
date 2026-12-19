import type { ComponentProps } from "react";
import { Input, Text, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { fontSize, fontWeight, radius } from "../tokens";

export interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  keyboardType?: ComponentProps<typeof Input>["keyboardType"];
  autoComplete?: ComponentProps<typeof Input>["autoComplete"];
  /** Phones capitalize and autocorrect by default; turn both off for emails, codes and usernames. */
  autoCapitalize?: ComponentProps<typeof Input>["autoCapitalize"];
  autoCorrect?: boolean;
  /** The most characters it takes. */
  maxLength?: number;
  /** Lets on-device tests (Maestro) find the input itself rather than its label. */
  testID?: string;
}

export function TextField({
  label,
  value,
  onChangeText,
  error,
  keyboardType,
  autoComplete,
  autoCapitalize,
  autoCorrect,
  maxLength,
  testID,
}: TextFieldProps) {
  return (
    <YStack gap={6}>
      <Text
        color="$textSoft"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.bodySm}
        fontWeight={fontWeight.medium}
      >
        {label}
      </Text>
      <Input
        role="textbox"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoComplete={autoComplete}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        maxLength={maxLength}
        testID={testID}
        height={48}
        paddingHorizontal={14}
        borderRadius={radius.md}
        borderWidth={1}
        borderColor={error ? "$danger" : { default: "$border", focus: "$accent" }}
        backgroundColor="$surface1"
        color="$text"
        placeholderTextColor="$textMuted"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.body}
      />
      {error ? (
        <Text role="alert" color="$danger" fontFamily={fontFamilies.ui} fontSize={fontSize.bodySm}>
          {error}
        </Text>
      ) : null}
    </YStack>
  );
}

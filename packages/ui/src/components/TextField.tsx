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
}

export function TextField({
  label,
  value,
  onChangeText,
  error,
  keyboardType,
  autoComplete,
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
        accessibilityRole="text"
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoComplete={autoComplete}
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
        <Text
          accessibilityRole="alert"
          color="$danger"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
        >
          {error}
        </Text>
      ) : null}
    </YStack>
  );
}

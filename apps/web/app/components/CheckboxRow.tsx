"use client";

import { Body, Icon } from "@screenbuff/ui";
import { Button as TamaguiButton, View } from "tamagui";

/** A tick box with its label; the whole row is the checkbox, so it is easy to hit. */
export function CheckboxRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <TamaguiButton
      role="checkbox"
      aria-label={label}
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      minHeight={44}
      height="auto"
      paddingHorizontal={0}
      flexDirection="row"
      alignItems="center"
      justifyContent="flex-start"
      gap={12}
      borderWidth={0}
      backgroundColor="transparent"
      cursor={disabled ? "default" : "pointer"}
      opacity={disabled ? 0.6 : 1}
      outlineStyle="solid"
      outlineColor="$accent"
      outlineWidth={{ default: 0, focus: 2 }}
    >
      <View
        width={22}
        height={22}
        borderRadius={6}
        borderWidth={2}
        borderColor={checked ? "$accent" : "$borderStrong"}
        backgroundColor={checked ? "$accent" : "transparent"}
        alignItems="center"
        justifyContent="center"
      >
        {checked ? <Icon name="check" size={14} color="$onAccent" /> : null}
      </View>
      <Body flex={1}>{label}</Body>
    </TamaguiButton>
  );
}

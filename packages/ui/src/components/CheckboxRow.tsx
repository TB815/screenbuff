import { Button as TamaguiButton, View } from "tamagui";
import { Body } from "./Body";
import { Icon } from "./Icon";

export interface CheckboxRowProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** A tick box with its label; the whole row is the checkbox, so it is easy to hit. */
export function CheckboxRow({ label, checked, disabled, onChange }: CheckboxRowProps) {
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
      {/* A button centers its text on the web. */}
      <Body flex={1} textAlign="left">
        {label}
      </Body>
    </TamaguiButton>
  );
}

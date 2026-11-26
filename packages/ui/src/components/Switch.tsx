import { Button as TamaguiButton, Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";

export interface SwitchProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  /** Shown to the left of the switch and used as its spoken name. */
  label: string;
}

/** An on/off row ("Contains spoilers", "Rewatch"). The whole row is the switch, so it is easy to hit. */
export function Switch({ checked = false, onChange, label }: SwitchProps) {
  return (
    <TamaguiButton
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onPress={() => onChange?.(!checked)}
      minHeight={layout.tapMin}
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      gap={12}
      borderWidth={0}
      backgroundColor="transparent"
      cursor="pointer"
      {...focusRing}
    >
      <Text
        color="$text"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.body}
        lineHeight={textLineHeight(22)}
        fontWeight={fontWeight.medium}
      >
        {label}
      </Text>
      <View
        width={52}
        height={32}
        flexShrink={0}
        borderRadius={radius.pill}
        backgroundColor={checked ? "$accent" : "$surface3"}
      >
        <View
          position="absolute"
          top={3}
          left={checked ? 23 : 3}
          width={26}
          height={26}
          borderRadius={radius.pill}
          backgroundColor={checked ? "$onAccent" : "$text"}
        />
      </View>
    </TamaguiButton>
  );
}

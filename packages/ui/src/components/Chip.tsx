import { type ReactNode, useState } from "react";
import { Button as TamaguiButton, Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { Icon, type IconName } from "./Icon";

export interface ChipProps {
  selected?: boolean;
  icon?: IconName;
  children?: ReactNode;
  onPress?: () => void;
  /** Dimmed and ignoring presses. */
  disabled?: boolean;
}

/**
 * A pill for filters, genres and quick picks. Selected chips are tinted and marked pressed.
 * The pill looks 36pt tall; the button around it is the full 44pt tap target.
 */
const PILL = 36;
// The button is a full tap target, but takes up only the pill's height in layout.
const OVERHANG = (layout.tapMin - PILL) / 2;

export function Chip({ selected = false, icon, children, onPress, disabled = false }: ChipProps) {
  const [focused, setFocused] = useState(false);
  const color = selected ? "$accent" : "$text";
  return (
    <TamaguiButton
      role="button"
      aria-pressed={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID="chip"
      height={layout.tapMin}
      marginVertical={-OVERHANG}
      outlineWidth={0}
      paddingHorizontal={0}
      alignSelf="flex-start"
      alignItems="center"
      justifyContent="center"
      borderWidth={0}
      backgroundColor="transparent"
      opacity={disabled ? 0.4 : 1}
      cursor={disabled ? "default" : "pointer"}
    >
      <View
        testID="chip-pill"
        data-focused={focused ? "true" : undefined}
        outlineStyle="solid"
        outlineColor="$accent"
        outlineWidth={focused ? 2 : 0}
        height={PILL}
        paddingHorizontal={14}
        flexDirection="row"
        alignItems="center"
        gap={6}
        borderRadius={radius.pill}
        borderWidth={1}
        borderColor={selected ? "$accent" : "$border"}
        backgroundColor={selected ? "$accentSoft" : "transparent"}
      >
        {icon ? <Icon name={icon} size={15} color={color} /> : null}
        <Text
          color={color}
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.medium}
        >
          {children}
        </Text>
      </View>
    </TamaguiButton>
  );
}

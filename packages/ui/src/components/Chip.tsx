import type { ReactNode } from "react";
import { Button as TamaguiButton, Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon, type IconName } from "./Icon";

export interface ChipProps {
  selected?: boolean;
  icon?: IconName;
  children?: ReactNode;
  onPress?: () => void;
}

/** A pill for filters, genres and quick picks. Selected chips are tinted and marked pressed. */
export function Chip({ selected = false, icon, children, onPress }: ChipProps) {
  const color = selected ? "$accent" : "$text";
  return (
    <TamaguiButton
      role="button"
      aria-pressed={selected}
      onPress={onPress}
      // 36pt look; the extra vertical hit area keeps the tap target at 44.
      height={36}
      hitSlop={{ top: 4, bottom: 4 }}
      paddingHorizontal={14}
      flexDirection="row"
      alignItems="center"
      alignSelf="flex-start"
      gap={6}
      borderRadius={radius.pill}
      borderWidth={1}
      borderColor={selected ? "$accent" : "$border"}
      backgroundColor={selected ? "$accentSoft" : "transparent"}
      cursor="pointer"
      {...focusRing}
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
    </TamaguiButton>
  );
}

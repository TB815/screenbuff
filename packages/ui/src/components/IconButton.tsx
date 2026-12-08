import { Button as TamaguiButton, Text } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon, type IconName } from "./Icon";

export interface IconButtonProps {
  icon: IconName;
  /** Spoken name, e.g. "Like". Required: the button has no visible text. */
  label: string;
  /** For toggles (like, bookmark): true tints it and marks it pressed. */
  active?: boolean;
  /** Shown beside the icon, e.g. a like count. */
  count?: number | string;
  onPress?: () => void;
  /** Dims it and ignores presses. */
  disabled?: boolean;
}

/** An icon (with an optional count) in a 44pt tap target: like, comment, share, report. */
export function IconButton({ icon, label, active, count, onPress, disabled }: IconButtonProps) {
  const color = active ? "$accent" : "$textMuted";
  return (
    <TamaguiButton
      role="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      opacity={disabled ? 0.4 : 1}
      minWidth={layout.tapMin}
      height={layout.tapMin}
      paddingHorizontal={count != null ? 10 : 0}
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      gap={6}
      borderWidth={0}
      borderRadius={radius.pill}
      backgroundColor={{ default: "transparent", hover: "$accentSoft" }}
      cursor={disabled ? "default" : "pointer"}
      {...focusRing}
    >
      <Icon name={icon} size={20} color={color} />
      {count != null ? (
        <Text
          color={color}
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.semibold}
        >
          {count}
        </Text>
      ) : null}
    </TamaguiButton>
  );
}

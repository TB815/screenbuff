import { Button as TamaguiButton, Spinner } from "tamagui";
import { fontFamilies } from "../fonts";
import { fontSize, fontWeight, layout, radius } from "../tokens";

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost";
  loading?: boolean;
  disabled?: boolean;
  /** The spoken name when the visible label alone is ambiguous ("Approve @dana" for "Approve"). */
  accessibilityLabel?: string;
  /** Lets on-device tests (Maestro) find the button when other text reads the same. */
  testID?: string;
}

const variants = {
  primary: { bg: "$accent", fg: "$onAccent", hover: "$accentHover", press: "$accentPress" },
  secondary: { bg: "$surface3", fg: "$text", hover: "$border", press: "$borderStrong" },
  ghost: { bg: "transparent", fg: "$accent", hover: "$accentSoft", press: "$accentSoft" },
} as const;

/** A real button: focusable and keyboard-activatable on web (renders a <button>). */
export function Button({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const v = variants[variant];
  const inactive = disabled || loading;
  return (
    <TamaguiButton
      role="button"
      testID={testID}
      aria-label={accessibilityLabel ?? label}
      aria-disabled={inactive}
      aria-busy={loading}
      disabled={inactive}
      onPress={inactive ? undefined : onPress}
      minHeight={layout.tapMin}
      paddingHorizontal={18}
      borderRadius={radius.md}
      borderWidth={0}
      alignItems="center"
      justifyContent="center"
      gap={8}
      backgroundColor={{ default: v.bg, hover: v.hover, press: v.press }}
      opacity={disabled ? 0.4 : 1}
      cursor={inactive ? "default" : "pointer"}
      icon={loading ? <Spinner color={v.fg} size="small" /> : undefined}
      color={v.fg}
      fontFamily={fontFamilies.ui}
      fontSize={fontSize.body}
      fontWeight={fontWeight.semibold}
      // A label that wraps (bigger text in a narrow card) stays centered.
      textAlign="center"
    >
      {label}
    </TamaguiButton>
  );
}

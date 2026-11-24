import { Spinner, Text, View } from "tamagui";
import { fontFamilies } from "../fonts";
import { fontSize, fontWeight, layout, radius } from "../tokens";

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost";
  loading?: boolean;
  disabled?: boolean;
}

const variants = {
  primary: { bg: "$accent", fg: "$onAccent", hover: "$accentHover", press: "$accentPress" },
  secondary: { bg: "$surface3", fg: "$text", hover: "$border", press: "$borderStrong" },
  ghost: { bg: "transparent", fg: "$accent", hover: "$accentSoft", press: "$accentSoft" },
} as const;

export function Button({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
}: ButtonProps) {
  const v = variants[variant];
  const inactive = disabled || loading;
  return (
    <View
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={inactive ? undefined : onPress}
      minHeight={layout.tapMin}
      paddingHorizontal={18}
      borderRadius={radius.md}
      alignItems="center"
      justifyContent="center"
      flexDirection="row"
      gap={8}
      backgroundColor={{ default: v.bg, hover: v.hover, press: v.press }}
      opacity={disabled ? 0.4 : 1}
      cursor={inactive ? "default" : "pointer"}
    >
      {loading ? <Spinner color={v.fg} size="small" /> : null}
      <Text
        color={v.fg}
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.body}
        fontWeight={fontWeight.semibold}
      >
        {label}
      </Text>
    </View>
  );
}

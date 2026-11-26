import type { ReactNode } from "react";
import { Pressable } from "react-native";

/**
 * A tappable row (a search result, a name in the cast list, a film on a person's screen),
 * read out as one item with `label`. Dims a little while pressed.
 */
export function PressRow({
  label,
  onPress,
  role = "button",
  gap = 14,
  wrap = false,
  children,
}: {
  label: string;
  onPress: () => void;
  role?: "button" | "link";
  gap?: number;
  /** Let the contents flow onto a second line (a long name and role). */
  wrap?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      role={role}
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        flexWrap: wrap ? "wrap" : "nowrap",
        gap,
        minHeight: 44,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Platform } from "react-native";
import { radius as radii } from "../tokens";
import { useThemeColor } from "./themeColor";

export interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  /** A 2:3 poster-shaped block (height is worked out from the width). */
  poster?: boolean;
}

/** A loading placeholder block with a gentle pulse. It holds still when reduced motion is on. */
export function Skeleton({
  width = "100%",
  height = 16,
  radius = 6,
  poster = false,
}: SkeletonProps) {
  const opacity = useRef(new Animated.Value(1)).current;
  const color = useThemeColor("$surface3");

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    const ask = AccessibilityInfo.isReduceMotionEnabled?.() ?? Promise.resolve(false);
    ask
      .catch(() => false)
      .then((reduced) => {
        if (cancelled || reduced) return;
        const to = (toValue: number) =>
          Animated.timing(opacity, {
            toValue,
            duration: 900,
            // The native driver doesn't exist on the web.
            useNativeDriver: Platform.OS !== "web",
          });
        loop = Animated.loop(Animated.sequence([to(0.45), to(1)]));
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);

  return (
    <Animated.View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        ...(poster ? { aspectRatio: 2 / 3 } : { height }),
        borderRadius: poster ? radii.sm : radius,
        backgroundColor: color,
        opacity,
      }}
    />
  );
}

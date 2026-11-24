// Values copied from docs/design/system/tokens/*.css. Do not change a color without asking Tyler.

export type ThemeColors = {
  bg: string;
  surface1: string;
  surface2: string;
  surface3: string;
  border: string;
  borderStrong: string;
  text: string;
  textSoft: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentPress: string;
  onAccent: string;
  accentSoft: string;
  sticker: string;
  onSticker: string;
  rating: string;
  ratingEmpty: string;
  success: string;
  warning: string;
  danger: string;
  onDanger: string;
  scrim: string;
  spoilerVeil: string;
  posterProtect: string;
};

const dark: ThemeColors = {
  bg: "#171615",
  surface1: "#22201E",
  surface2: "#2C2A27",
  surface3: "#3A3733",
  border: "#3A3733",
  borderStrong: "#5A564F",
  text: "#F2EEE6",
  textSoft: "#D8D3C9",
  textMuted: "#A8A39B",
  accent: "#8FA2FF",
  accentHover: "#A5B4FF",
  accentPress: "#7A8EF0",
  onAccent: "#0B1030",
  accentSoft: "rgba(143, 162, 255, 0.16)",
  sticker: "#F7B733",
  onSticker: "#2A1B00",
  rating: "#F7B733",
  ratingEmpty: "#3A3733",
  success: "#6FD49B",
  warning: "#F7B733",
  danger: "#FF6B6B",
  onDanger: "#2A0505",
  scrim: "rgba(10, 9, 8, 0.64)",
  spoilerVeil: "rgba(34, 32, 30, 0.92)",
  posterProtect: "rgba(23, 22, 21, 0.72)",
};

const light: ThemeColors = {
  bg: "#E9E4D8",
  surface1: "#F3EFE5",
  surface2: "#E1DBCD",
  surface3: "#D6CFBF",
  border: "#D6CFBF",
  borderStrong: "#A39C8C",
  text: "#1A1917",
  textSoft: "#3A3733",
  textMuted: "#5C574F",
  accent: "#4458D6",
  accentHover: "#3A4CC2",
  accentPress: "#3042AE",
  onAccent: "#FFFFFF",
  accentSoft: "rgba(68, 88, 214, 0.12)",
  sticker: "#F7B733",
  onSticker: "#2A1B00",
  rating: "#C98F0A",
  ratingEmpty: "#C6BEAC",
  success: "#1F7A4A",
  warning: "#8A5E00",
  danger: "#C23030",
  onDanger: "#FFFFFF",
  scrim: "rgba(26, 25, 23, 0.48)",
  spoilerVeil: "rgba(243, 239, 229, 0.94)",
  posterProtect: "rgba(23, 22, 21, 0.72)",
};

/** Dark is the default theme. */
export const themes = { dark, light } as const;

/** 4pt spacing scale (spacing.css), px. */
export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radius = {
  xs: 4,
  sm: 8, // posters
  md: 12, // buttons, inputs, controls
  lg: 14, // cards
  xl: 20, // sheets, modals
  pill: 999,
} as const;

/** Type scale (typography.css), px. */
export const fontSize = {
  fatXl: 88,
  fatLg: 56,
  fatMd: 44,
  displayXl: 40,
  displayLg: 32,
  title: 24,
  heading: 20,
  subheading: 17,
  body: 15,
  bodySm: 13,
  review: 17,
  reviewSm: 15,
  caption: 12,
  label: 10,
} as const;

export const lineHeight = {
  tight: 1.05,
  snug: 1.2,
  body: 1.5,
  review: 1.6,
} as const;

export const letterSpacing = {
  display: "-0.02em",
  label: "0.1em",
} as const;

export const fontWeight = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
  heavy: "800",
} as const;

/** Layout (spacing.css), px. */
export const layout = {
  gutterPhone: 16,
  gutterTablet: 24,
  gutterDesktop: 32,
  contentMax: 1120,
  tapMin: 44,
} as const;

/** Motion durations in ms. */
export const duration = { fast: 120, base: 200, slow: 360 } as const;

/** Cubic-bezier control points [x1, y1, x2, y2]; CSS strings via `easingCss`. */
export const easing = {
  out: [0.2, 0.8, 0.2, 1],
  pop: [0.3, 1.4, 0.5, 1],
} as const;

export const easingCss = {
  out: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  pop: "cubic-bezier(0.3, 1.4, 0.5, 1)",
} as const;

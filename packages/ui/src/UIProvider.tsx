import type { ReactNode } from "react";
import { TamaguiProvider } from "tamagui";
import { tamaguiConfig } from "./tamagui.config";

export interface UIProviderProps {
  children: ReactNode;
  /** Defaults to "dark", the design's default theme. */
  theme?: "dark" | "light";
}

/** Wraps the app in the Tamagui config with the dark theme by default. */
export function UIProvider({ children, theme = "dark" }: UIProviderProps) {
  return (
    <TamaguiProvider config={tamaguiConfig} defaultTheme={theme}>
      {children}
    </TamaguiProvider>
  );
}

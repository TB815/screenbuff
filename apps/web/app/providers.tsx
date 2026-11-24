"use client";

import { UIProvider } from "@screenbuff/ui";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  return <UIProvider>{children}</UIProvider>;
}

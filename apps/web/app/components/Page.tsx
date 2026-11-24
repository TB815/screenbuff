"use client";

import { Screen } from "@screenbuff/ui";
import type { ReactNode } from "react";
import { YStack } from "tamagui";

/** A centered single-column page, used by every screen in the sign-in flow. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <Screen minHeight="100vh" alignItems="center" justifyContent="center" padding={16}>
      <YStack role="main" width="100%" maxWidth={400} gap={20}>
        {children}
      </YStack>
    </Screen>
  );
}

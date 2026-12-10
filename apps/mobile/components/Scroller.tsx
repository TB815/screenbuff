import { Screen } from "@screenbuff/ui";
import type { ReactNode } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { YStack } from "tamagui";

/**
 * A scrolling screen for the catalog (Home, search, titles, people), laid out like the mobile UI
 * kit: 16pt side gutters. Tab screens keep clear of the top only (the tab bar handles the
 * bottom); screens opened over the tabs keep clear of both.
 */
export function Scroller({
  children,
  top,
  edges = ["top"],
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  /** Pinned above the scrolling part, like the back button bar. */
  top?: ReactNode;
  edges?: Edge[];
  /** Pull down to reload, when given. */
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }} edges={edges}>
        {top}
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          // iPhones: keep the field being typed in above the keyboard (Android does this itself).
          automaticallyAdjustKeyboardInsets
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} />
            ) : undefined
          }
        >
          <YStack role="main" gap={24} paddingTop={top ? 4 : 16}>
            {children}
          </YStack>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

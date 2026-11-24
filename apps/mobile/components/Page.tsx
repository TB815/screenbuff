import { Screen } from "@screenbuff/ui";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { YStack } from "tamagui";

/** A centered single-column screen, used by every screen in the sign-in flow. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 16 }}
            keyboardShouldPersistTaps="handled"
          >
            <YStack role="main" width="100%" maxWidth={400} alignSelf="center" gap={20}>
              {children}
            </YStack>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}

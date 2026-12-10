import { Body, Heading, Screen } from "@screenbuff/ui";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { View, XStack, YStack } from "tamagui";

/**
 * One step of first-time setup (favorites, services, then the optional import), laid out like
 * ui_kits/mobile/Onboarding.jsx: a three-part progress bar, a big heading, a line of help, the
 * step itself, and the buttons pinned at the bottom. The same words as the web's WelcomeStep.
 */
export function WelcomeStep({
  step,
  title,
  help,
  children,
  actions,
}: {
  step: 1 | 2 | 3;
  title: string;
  help: string;
  children?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            <YStack role="main" gap={20} paddingBottom={16}>
              <XStack gap={6} aria-label={`Step ${step} of 3`} role="img">
                {[1, 2, 3].map((i) => (
                  <View
                    key={i}
                    flex={1}
                    height={4}
                    borderRadius={2}
                    backgroundColor={i <= step ? "$accent" : "$surface3"}
                  />
                ))}
              </XStack>
              <YStack gap={8}>
                <Heading fontSize={32}>{title}</Heading>
                <Body color="$textMuted">{help}</Body>
              </YStack>
              {children}
            </YStack>
          </ScrollView>
          <YStack gap={10} paddingHorizontal={16} paddingTop={8} paddingBottom={24}>
            {actions}
          </YStack>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}

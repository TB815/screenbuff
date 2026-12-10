"use client";

import { Body, Heading, Screen } from "@screenbuff/ui";
import type { ReactNode } from "react";
import { View, XStack, YStack } from "tamagui";

/**
 * One step of first-time setup (favorites, services, then the optional import), adapted from the phone kit's
 * onboarding: a three-part progress bar, a big heading, a line of help, the step itself, and
 * the buttons at the bottom.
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
    <Screen minHeight="100vh" alignItems="center" padding={16} paddingTop={40}>
      <YStack role="main" width="100%" maxWidth={640} gap={24}>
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
          <Heading render="h1" fontSize={32}>
            {title}
          </Heading>
          <Body color="$textMuted">{help}</Body>
        </YStack>
        {children}
        <XStack gap={12} justifyContent="flex-end" flexWrap="wrap">
          {actions}
        </XStack>
      </YStack>
    </Screen>
  );
}

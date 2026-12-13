"use client";

import { track } from "@screenbuff/analytics";
import type { PicksResult } from "@screenbuff/db";
import { Body, EmptyState, Heading, JustWatchCredit, PickCard } from "@screenbuff/ui";
import { useEffect } from "react";
import { XStack, YStack } from "tamagui";
import { Content } from "../components/Content";
import { usePicks } from "../components/picks";

/** "Something different": the bold picks as a wrapping grid, with the same buttons as Home. */
export function ForYouView({ initial }: { initial: PicksResult | null }) {
  const { result, picks, error, cardProps } = usePicks("bold", initial);

  useEffect(() => {
    track("bolder_opened");
  }, []);

  return (
    <Content>
      <YStack gap={24}>
        <Heading render="h1" fontSize={32}>
          Something different
        </Heading>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {!result ? (
          <EmptyState glyph="!" title="We couldn't load this right now. Try again in a minute." />
        ) : picks.length === 0 ? (
          <EmptyState title="Nothing bold yet">
            Rate a few more titles and check back tomorrow.
          </EmptyState>
        ) : (
          <XStack gap={16} flexWrap="wrap" alignItems="flex-start">
            {picks.map((pick) => {
              const { key, ...card } = cardProps(pick);
              return <PickCard key={key} {...card} />;
            })}
          </XStack>
        )}
        <JustWatchCredit />
      </YStack>
    </Content>
  );
}

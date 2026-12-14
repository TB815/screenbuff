"use client";

import type { PicksResult } from "@screenbuff/db";
import { Body, PickRow } from "@screenbuff/ui";
import { YStack } from "tamagui";
import { usePicks } from "../components/picks";
import { TextLink } from "../components/TextLink";

const INTRO = "Rate a few titles you've watched to make these picks personal.";

/** Home's picks row: "Picked for you", or "Popular right now" until there are personal picks. */
export function PicksSection({ initial }: { initial: PicksResult | null }) {
  const { result, row, picks, error, cardProps } = usePicks("home", initial);
  // Couldn't load, or nothing to show: the row just isn't there.
  if (!result || (picks.length === 0 && !error)) return null;

  const personal = row === "safe";
  const heading = personal ? "Picked for you" : "Popular right now";
  return (
    <section aria-label={heading}>
      <YStack gap={8}>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        <PickRow
          heading={heading}
          intro={personal ? undefined : INTRO}
          items={picks.map(cardProps)}
          footer={
            personal ? <TextLink href="/for-you">Want something bolder?</TextLink> : undefined
          }
        />
      </YStack>
    </section>
  );
}

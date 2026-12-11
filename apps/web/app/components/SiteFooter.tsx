"use client";

import { TmdbAttribution } from "@screenbuff/ui";
import { YStack } from "tamagui";
import { frame } from "./Content";
import { TextLink } from "./TextLink";

/** Every page's footer. TMDB's terms require its attribution wherever its data is shown. */
export function SiteFooter() {
  return (
    <YStack render="footer" borderTopWidth={1} borderTopColor="$border">
      <div style={{ ...frame, paddingTop: 24, paddingBottom: 32 }}>
        <YStack gap={12}>
          <TextLink href="/guidelines" color="$textMuted">
            Community guidelines
          </TextLink>
          <TmdbAttribution />
        </YStack>
      </div>
    </YStack>
  );
}

"use client";

import { TmdbAttribution } from "@screenbuff/ui";
import { YStack } from "tamagui";
import { frame } from "./Content";

/** Every page's footer. TMDB's terms require its attribution wherever its data is shown. */
export function SiteFooter() {
  return (
    <YStack render="footer" borderTopWidth={1} borderTopColor="$border">
      <div style={{ ...frame, paddingTop: 24, paddingBottom: 32 }}>
        <TmdbAttribution />
      </div>
    </YStack>
  );
}

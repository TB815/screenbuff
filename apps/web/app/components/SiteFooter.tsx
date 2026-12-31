"use client";

import type { LegalLink } from "@screenbuff/db";
import { TmdbAttribution } from "@screenbuff/ui";
import { XStack, YStack } from "tamagui";
import { frame } from "./Content";
import { TextLink } from "./TextLink";

/** Every page's footer, with the legal pages that are published. TMDB's terms require its attribution wherever its data is shown. */
export function SiteFooter({ legal }: { legal: LegalLink[] }) {
  return (
    <YStack render="footer" borderTopWidth={1} borderTopColor="$border">
      <div style={{ ...frame, paddingTop: 24, paddingBottom: 32 }}>
        <YStack gap={12}>
          <XStack flexWrap="wrap" columnGap={20} rowGap={12}>
            <TextLink href="/guidelines" color="$textMuted">
              Community guidelines
            </TextLink>
            {legal.map((page) => (
              <TextLink key={page.slug} href={`/legal/${page.slug}`} color="$textMuted">
                {page.title}
              </TextLink>
            ))}
          </XStack>
          <TmdbAttribution />
        </YStack>
      </div>
    </YStack>
  );
}

"use client";

import { track } from "@screenbuff/analytics";
import { unmarkPick, yearOf, type HiddenPick } from "@screenbuff/db";
import { Body, Heading, HiddenPickRow } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { PICK_FAILED } from "../../components/picks";
import { TextLink } from "../../components/TextLink";

const MARK_LABELS: Record<HiddenPick["mark"], string> = {
  not_interested: "Not interested",
  already_seen: "Already seen",
};

const EMPTY = "Nothing hidden. Titles you mark Not interested or Already seen show up here.";

/** /settings/hidden-picks: everything marked Not interested or Already seen, each with Undo. */
export function HiddenPicksView({ initial }: { initial: HiddenPick[] }) {
  const [hidden, setHidden] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function undo(item: HiddenPick) {
    setBusy(item.title.id);
    setError(null);
    try {
      await unmarkPick(createClient(), item.title.id);
      setHidden((current) => current.filter((h) => h.title.id !== item.title.id));
      track("pick_undone", { mark: item.mark });
    } catch {
      setError(PICK_FAILED);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={560}>
        <YStack gap={6}>
          <TextLink href="/settings/account" color="$textMuted">
            Your account
          </TextLink>
          <Heading render="h1" fontSize={32}>
            Hidden from picks
          </Heading>
        </YStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {hidden.length === 0 ? (
          <Body color="$textMuted">{EMPTY}</Body>
        ) : (
          <ul aria-label="Hidden from picks" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {hidden.map((item) => (
              <li key={item.title.id} style={{ padding: "12px 0" }}>
                <HiddenPickRow
                  title={item.title.name}
                  year={yearOf(item.title.release_date)}
                  markLabel={MARK_LABELS[item.mark]}
                  busy={busy === item.title.id}
                  onUndo={() => void undo(item)}
                />
              </li>
            ))}
          </ul>
        )}
      </YStack>
    </Content>
  );
}

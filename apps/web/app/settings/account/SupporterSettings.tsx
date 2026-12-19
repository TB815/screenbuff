"use client";

import { setEarlyAccess } from "@screenbuff/db";
import { Body, Heading, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { TextLink } from "../../components/TextLink";

/**
 * Supporters: the early-access switch and their membership. Everyone else: a link to join while
 * memberships are on sale, and nothing at all before that.
 */
export function SupporterSettings({
  supporter,
  earlyAccess,
  salesOpen,
}: {
  supporter: boolean;
  earlyAccess: boolean;
  salesOpen: boolean;
}) {
  if (!supporter && !salesOpen) return null;
  return (
    <section aria-label="Supporter">
      <YStack gap={8}>
        <Heading render="h2" fontSize={20}>
          Supporter
        </Heading>
        {supporter ? (
          <>
            <EarlyAccessSwitch initial={earlyAccess} />
            <TextLink href="/supporter">Manage membership</TextLink>
          </>
        ) : (
          <TextLink href="/supporter">Become a supporter</TextLink>
        )}
      </YStack>
    </section>
  );
}

/** Flips straight away, and flips back if the save fails. */
function EarlyAccessSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(next: boolean) {
    setOn(next);
    setSaving(true);
    setFailed(false);
    try {
      await setEarlyAccess(createClient(), next);
    } catch {
      setOn(!next);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <YStack gap={4}>
      <Switch
        label="Try new features early"
        checked={on}
        disabled={saving}
        onChange={(next) => void save(next)}
      />
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t save that just now. Try again.
        </Body>
      ) : null}
    </YStack>
  );
}

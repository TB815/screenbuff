"use client";

import { setEarlyAccess, supporterSettings } from "@screenbuff/db";
import { Body, Heading, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { TextLink } from "../../components/TextLink";

/**
 * Supporters: the early-access switch and their membership. Someone with only a billing account: their
 * membership. Anyone who isn't a supporter: a link to join while memberships are on sale.
 */
export function SupporterSettings({
  supporter,
  member,
  earlyAccess,
  salesOpen,
}: {
  supporter: boolean;
  /** A supporter, or has a billing account. */
  member: boolean;
  earlyAccess: boolean;
  salesOpen: boolean;
}) {
  const shown = supporterSettings({ supporter, member, salesOpen });
  if (!shown) return null;
  return (
    <section aria-label="Supporter">
      <YStack gap={8}>
        <Heading render="h2" fontSize={20}>
          Supporter
        </Heading>
        {shown.earlyAccess ? <EarlyAccessSwitch initial={earlyAccess} /> : null}
        {shown.manage ? <TextLink href="/supporter">Manage membership</TextLink> : null}
        {shown.join ? <TextLink href="/supporter">Become a supporter</TextLink> : null}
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

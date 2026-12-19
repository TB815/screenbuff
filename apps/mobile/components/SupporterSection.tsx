import {
  billingErrorCopy,
  openBillingPortal,
  setEarlyAccess,
  supporterSettings,
  type BillingError,
} from "@screenbuff/db";
import { Button, Heading, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { Linking } from "react-native";
import { YStack } from "tamagui";
import { publicEnv } from "../lib/env";
import { openMembership, salesOpen, supporterPageUrl, type Membership } from "../lib/membership";
import { supabase } from "../lib/supabase";
import { ErrorText } from "./ErrorText";

/**
 * Supporters: the early-access switch and their membership. Someone with only a billing account: their
 * membership. Anyone who isn't a supporter: a way to the website's page while memberships are on
 * sale (never a price here).
 */
export function SupporterSection({ membership }: { membership: Membership }) {
  const { supporter, member, earlyAccess } = membership;
  const shown = supporterSettings({ supporter, member, salesOpen: salesOpen() });
  if (!shown) return null;
  return (
    <YStack role="region" aria-label="Supporter" gap={8}>
      <Heading fontSize={20}>Supporter</Heading>
      {shown.earlyAccess ? <EarlyAccessSwitch initial={earlyAccess} /> : null}
      {shown.manage ? <ManageMembership /> : null}
      {shown.join ? <Join /> : null}
    </YStack>
  );
}

/** Opens Stripe's own page in the phone's browser. */
function ManageMembership() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BillingError | null>(null);

  async function manage() {
    setBusy(true);
    setError(null);
    setError(
      await openMembership(
        () => openBillingPortal(supabase()),
        (url) => Linking.openURL(url),
      ),
    );
    setBusy(false);
  }

  return (
    <>
      <Button
        label="Manage membership"
        variant="secondary"
        loading={busy}
        onPress={() => void manage()}
      />
      <ErrorText>{error && billingErrorCopy(error)}</ErrorText>
    </>
  );
}

function Join() {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        label="Become a supporter"
        variant="secondary"
        onPress={() => {
          setFailed(false);
          Linking.openURL(supporterPageUrl(publicEnv().SITE_URL)).catch(() => setFailed(true));
        }}
      />
      <ErrorText>{failed ? "We couldn't open that page. Try again." : null}</ErrorText>
    </>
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
      await setEarlyAccess(supabase(), next);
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
      <ErrorText>{failed ? "We couldn't save that just now. Try again." : null}</ErrorText>
    </YStack>
  );
}

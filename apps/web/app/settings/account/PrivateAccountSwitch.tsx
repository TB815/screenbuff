"use client";

import { setAccountPrivate } from "@screenbuff/db";
import { Body, MakePublicSheet, Switch } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

/**
 * The "Private account" switch. It flips straight away and flips back if the save fails. Turning
 * it off asks first, because going public can't be fully undone.
 */
export function PrivateAccountSwitch({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(next: boolean) {
    setConfirming(false);
    setOn(next);
    setSaving(true);
    setFailed(false);
    try {
      await setAccountPrivate(createClient(), next);
      router.refresh();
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
        label="Private account"
        checked={on}
        disabled={saving}
        onChange={(next) => (next ? void save(true) : setConfirming(true))}
      />
      <Body color="$textSoft">
        Only people you approve can see your activity. People who already follow you still can.
      </Body>
      <MakePublicSheet
        open={confirming}
        onConfirm={() => void save(false)}
        onCancel={() => setConfirming(false)}
      />
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t save that just now. Try again.
        </Body>
      ) : null}
    </YStack>
  );
}

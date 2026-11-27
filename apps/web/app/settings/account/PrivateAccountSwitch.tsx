"use client";

import { setAccountPrivate } from "@screenbuff/db";
import { Body, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

/** The "Private account" switch. It flips straight away and flips back if the save fails. */
export function PrivateAccountSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [failed, setFailed] = useState(false);

  async function change(next: boolean) {
    setOn(next);
    setFailed(false);
    try {
      await setAccountPrivate(createClient(), next);
    } catch {
      setOn(!next);
      setFailed(true);
    }
  }

  return (
    <YStack gap={4}>
      <Switch label="Private account" checked={on} onChange={(next) => void change(next)} />
      <Body color="$textSoft">Only people you approve can see your activity.</Body>
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t save that just now. Try again.
        </Body>
      ) : null}
    </YStack>
  );
}

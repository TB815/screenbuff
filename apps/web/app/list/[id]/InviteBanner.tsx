"use client";

import { answerListInvite, listErrorCopy } from "@screenbuff/db";
import { Body, Button } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

/** "@owner invited you to add to this list." with Accept invitation and Decline. */
export function InviteBanner({ listId, owner }: { listId: number; owner: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(accept: boolean) {
    setBusy(accept ? "accept" : "decline");
    setError(null);
    try {
      await answerListInvite(createClient(), listId, accept);
      router.refresh();
    } catch (e) {
      setError(listErrorCopy(e));
      // A stale invite is gone either way, so show the page as it is now.
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <YStack
      role="region"
      aria-label="List invitation"
      gap={12}
      padding={16}
      borderRadius={16}
      backgroundColor="$accentSoft"
    >
      <Body>{`@${owner} invited you to add to this list.`}</Body>
      <XStack gap={12} flexWrap="wrap">
        <Button
          label="Accept invitation"
          loading={busy === "accept"}
          disabled={busy !== null}
          onPress={() => void answer(true)}
        />
        <Button
          label="Decline"
          variant="secondary"
          loading={busy === "decline"}
          disabled={busy !== null}
          onPress={() => void answer(false)}
        />
      </XStack>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
    </YStack>
  );
}

"use client";

import { track } from "@screenbuff/analytics";
import { completeOnboarding, setStreamingServices } from "@screenbuff/db";
import { Body, Button, Chip } from "@screenbuff/ui";
import { useState } from "react";
import { XStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { WelcomeStep } from "../WelcomeStep";

const saveFailed = "We couldn't save that just now. Try again in a moment.";

/**
 * Setup step 2: tap the streaming services you have. "Done" saves them; both buttons then mark
 * setup finished and go Home. (Importing history comes later, so it's always skipped for now.)
 */
export function ServicesForm({
  providers,
  initial,
}: {
  providers: { id: number; name: string }[];
  initial: number[];
}) {
  const [picked, setPicked] = useState<number[]>(initial);
  const [busy, setBusy] = useState<"done" | "skip" | null>(null);
  const [error, setError] = useState<string | undefined>();

  const toggle = (id: number) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );

  async function finish(save: boolean) {
    setBusy(save ? "done" : "skip");
    setError(undefined);
    try {
      const client = createClient();
      if (save) await setStreamingServices(client, picked);
      await completeOnboarding(client);
    } catch {
      setBusy(null);
      setError(saveFailed);
      return;
    }
    if (save && picked.length > 0) track("services_picked", { count: picked.length });
    track("onboarding_completed", { skipped_import: true });
    // A full load, so the layout's nav bar sees that setup is finished.
    window.location.assign("/home");
  }

  return (
    <WelcomeStep
      step={2}
      title="Which services do you have?"
      help="We'll use these to show you where things are streaming."
      actions={
        <>
          <Button
            label="Skip for now"
            variant="ghost"
            loading={busy === "skip"}
            disabled={busy === "done"}
            onPress={() => void finish(false)}
          />
          <Button
            label="Done"
            loading={busy === "done"}
            disabled={busy === "skip"}
            onPress={() => void finish(true)}
          />
        </>
      }
    >
      <XStack flexWrap="wrap" gap={10}>
        {providers.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Chip
              key={p.id}
              selected={on}
              icon={on ? "check" : undefined}
              onPress={() => toggle(p.id)}
            >
              {p.name}
            </Chip>
          );
        })}
      </XStack>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
    </WelcomeStep>
  );
}

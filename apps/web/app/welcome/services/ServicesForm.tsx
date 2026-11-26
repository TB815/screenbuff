"use client";

import { track } from "@screenbuff/analytics";
import { finishSetup, SAVE_FAILED_COPY, toggleService } from "@screenbuff/db";
import { Body, Button, Chip } from "@screenbuff/ui";
import { useState } from "react";
import { XStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { WelcomeStep } from "../WelcomeStep";

/**
 * Setup step 2: tap the streaming services you have. "Done" saves them; both buttons then mark
 * setup finished and go Home. (Importing history comes later, so it's always skipped for now.)
 */
export function ServicesForm({
  providers,
  initial,
  alreadyOnboarded,
}: {
  providers: { id: number; name: string }[];
  initial: number[];
  /** Setup was already finished before (someone coming back to this page). */
  alreadyOnboarded: boolean;
}) {
  const [picked, setPicked] = useState<number[]>(initial);
  const [busy, setBusy] = useState<"done" | "skip" | null>(null);
  const [error, setError] = useState<string | undefined>();

  const toggle = (id: number) => setPicked((current) => toggleService(current, id));

  async function finish(save: boolean) {
    setBusy(save ? "done" : "skip");
    setError(undefined);
    let completedNow: boolean;
    try {
      ({ completedNow } = await finishSetup(
        createClient(),
        save ? picked : null,
        alreadyOnboarded,
      ));
    } catch {
      setBusy(null);
      setError(SAVE_FAILED_COPY);
      return;
    }
    if (save && picked.length > 0) track("services_picked", { count: picked.length });
    // Once per person: not when someone already set up comes back and presses Done.
    if (completedNow) track("onboarding_completed", { skipped_import: true });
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

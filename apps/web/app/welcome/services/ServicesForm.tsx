"use client";

import { track } from "@screenbuff/analytics";
import { finishSetup, SAVE_FAILED_COPY, serviceGroups, toggleService } from "@screenbuff/db";
import { Body, Button, Chip, SearchField } from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { WelcomeStep } from "../WelcomeStep";

/**
 * Setup step 2: tap the streaming services you have. "Done" saves them; both buttons then mark
 * setup finished and go on to the optional import step, which sends onboarding_completed. Someone
 * coming back after setup goes home instead.
 */
export function ServicesForm({
  providers,
  initial,
  alreadyOnboarded,
}: {
  providers: { id: number; name: string; display_priority: number | null }[];
  initial: number[];
  /** Setup was already finished before (someone coming back to this page). */
  alreadyOnboarded: boolean;
}) {
  const [picked, setPicked] = useState<number[]>(initial);
  const [busy, setBusy] = useState<"done" | "skip" | null>(null);
  const [error, setError] = useState<string | undefined>();

  const [showMore, setShowMore] = useState(false);
  const [query, setQuery] = useState("");
  // Anything picked (including from the search) joins the main row, so every choice stays visible.
  const { featured, more } = serviceGroups(providers, picked, query);

  const toggle = (id: number) => setPicked((current) => toggleService(current, id));
  const chip = (p: { id: number; name: string }) => {
    const on = picked.includes(p.id);
    return (
      <Chip key={p.id} selected={on} icon={on ? "check" : undefined} onPress={() => toggle(p.id)}>
        {p.name}
      </Chip>
    );
  };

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
    // Someone already set up who came back to change their services goes home, not on to the
    // import step. Otherwise: a full load, so the layout's nav bar sees that setup is finished.
    // The import step sends onboarding_completed (it knows whether the person skipped importing);
    // `new` tells it this is their first time through.
    if (alreadyOnboarded) window.location.assign("/home");
    else window.location.assign(completedNow ? "/welcome/import?new=1" : "/welcome/import");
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
        {featured.map(chip)}
      </XStack>
      {showMore ? (
        <YStack gap={12}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search other services"
            label="Search other streaming services"
          />
          {query.trim() === "" ? (
            <Body color="$textMuted">Type a service's name to find it.</Body>
          ) : more.length === 0 ? (
            <Body color="$textMuted">Nothing else matches that.</Body>
          ) : (
            <XStack flexWrap="wrap" gap={10}>
              {more.map(chip)}
            </XStack>
          )}
        </YStack>
      ) : (
        <XStack>
          <Button label="More services" variant="secondary" onPress={() => setShowMore(true)} />
        </XStack>
      )}
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
    </WelcomeStep>
  );
}

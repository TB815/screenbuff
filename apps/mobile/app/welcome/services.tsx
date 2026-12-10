import { track } from "@screenbuff/analytics";
import {
  finishSetup,
  getMyStreamingServices,
  listStreamingProviders,
  SAVE_FAILED_COPY,
  serviceGroups,
  toggleService,
} from "@screenbuff/db";
import { Body, Button, Chip, SearchField } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { Loading, Unavailable } from "../../components/LoadStates";
import { WelcomeStep } from "../../components/WelcomeStep";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

type Provider = { id: number; name: string; display_priority: number | null };

/**
 * Setup step 2, "Which services do you have?": tap the streaming services you have. "Done"
 * saves them; both buttons then mark setup finished and go on to the optional import step.
 * Same words and analytics as the web's ServicesForm.
 */
export default function Services() {
  const router = useRouter();
  const { state, refreshProfile } = useAuth();
  const onboarded = state.status === "ready" && state.onboarded;
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState<"done" | "skip" | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [showMore, setShowMore] = useState(false);
  const [query, setQuery] = useState("");
  // Anything picked (including from the search) joins the main row, so every choice stays visible.
  const { featured, more } = serviceGroups(providers ?? [], picked, query);
  const chip = (p: Provider) => {
    const on = picked.includes(p.id);
    return (
      <Chip
        key={p.id}
        selected={on}
        icon={on ? "check" : undefined}
        onPress={() => setPicked((current) => toggleService(current, p.id))}
      >
        {p.name}
      </Chip>
    );
  };

  useEffect(() => {
    let stale = false;
    const client = supabase();
    setLoadFailed(false);
    Promise.all([listStreamingProviders(client), getMyStreamingServices(client)])
      .then(([all, mine]) => {
        if (stale) return;
        setProviders(
          all.map((p) => ({ id: p.id, name: p.name, display_priority: p.display_priority })),
        );
        setPicked(mine);
      })
      .catch(() => !stale && setLoadFailed(true));
    return () => {
      stale = true;
    };
  }, [attempt]);

  async function finish(save: boolean) {
    setBusy(save ? "done" : "skip");
    setError(undefined);
    let completedNow: boolean;
    try {
      ({ completedNow } = await finishSetup(supabase(), save ? picked : null, onboarded));
    } catch {
      setBusy(null);
      setError(SAVE_FAILED_COPY);
      return;
    }
    if (save && picked.length > 0) track("services_picked", { count: picked.length });
    // Someone already set up who came back to change their services goes home. Otherwise load the
    // finished setup first, so the gate lets us on. The import step sends onboarding_completed (it
    // knows whether the person skipped importing); "new" tells it this is their first time through.
    await refreshProfile();
    if (onboarded) router.replace("/home");
    else router.replace(completedNow ? "/welcome/import?new=1" : "/welcome/import");
  }

  return (
    <WelcomeStep
      step={2}
      title="Which services do you have?"
      help="We'll use these to show you where things are streaming."
      actions={
        <>
          <Button
            label="Done"
            loading={busy === "done"}
            disabled={busy === "skip"}
            onPress={() => void finish(true)}
          />
          <Button
            label="Skip for now"
            variant="ghost"
            loading={busy === "skip"}
            disabled={busy === "done"}
            onPress={() => void finish(false)}
          />
        </>
      }
    >
      {loadFailed ? <Unavailable onRetry={() => setAttempt((n) => n + 1)} /> : null}
      {!providers && !loadFailed ? <Loading /> : null}
      {providers ? (
        <XStack flexWrap="wrap" gap={10}>
          {featured.map(chip)}
        </XStack>
      ) : null}
      {providers && showMore ? (
        <YStack gap={12}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search other services"
            label="Search other streaming services"
            testID="service-search"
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
      ) : null}
      {providers && !showMore ? (
        <XStack>
          <Button label="More services" variant="secondary" onPress={() => setShowMore(true)} />
        </XStack>
      ) : null}
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
    </WelcomeStep>
  );
}

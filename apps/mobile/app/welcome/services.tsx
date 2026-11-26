import { track } from "@screenbuff/analytics";
import {
  finishSetup,
  getMyStreamingServices,
  listStreamingProviders,
  SAVE_FAILED_COPY,
  toggleService,
} from "@screenbuff/db";
import { Body, Button, Chip } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { XStack } from "tamagui";
import { Loading, Unavailable } from "../../components/LoadStates";
import { WelcomeStep } from "../../components/WelcomeStep";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

type Provider = { id: number; name: string };

/**
 * Setup step 2, "Which services do you have?": tap the streaming services you have. "Done"
 * saves them; both buttons then mark setup finished and go Home. (Importing history comes
 * later, so it's always skipped for now.) Same words and analytics as the web's ServicesForm.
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

  useEffect(() => {
    let stale = false;
    const client = supabase();
    setLoadFailed(false);
    Promise.all([listStreamingProviders(client), getMyStreamingServices(client)])
      .then(([all, mine]) => {
        if (stale) return;
        setProviders(all.map((p) => ({ id: p.id, name: p.name })));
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
    // Once per person: not when someone already set up comes back and presses Done.
    if (completedNow) track("onboarding_completed", { skipped_import: true });
    // Load the finished setup first, so the gate lets us into Home.
    await refreshProfile();
    router.replace("/home");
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
          {providers.map((p) => {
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
          })}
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

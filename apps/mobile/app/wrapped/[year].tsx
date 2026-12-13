import { track } from "@screenbuff/analytics";
import { getWrapped, WrappedError, wrappedSlides, type WrappedSlide } from "@screenbuff/db";
import { Screen, WrappedPlayer } from "@screenbuff/ui";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { BackHandler } from "react-native";
import { Loading, Unavailable } from "../../components/LoadStates";
import { CardShareSheet } from "../../components/ShareButton";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

type State =
  | { status: "loading" }
  | { status: "ready"; slides: WrappedSlide[] }
  | { status: "closed" } // not open yet, or nothing logged: back to Stats
  | { status: "failed" };

/**
 * screenbuff://wrapped/{year}: your year in review, full screen, signed in only. Same rules as the
 * website's /wrapped/{year}: not open yet (before 1 December, unless you are staff) or nothing
 * logged goes back to your Stats tab. The Android Back button closes it.
 */
export default function WrappedRoute() {
  const { year: param } = useLocalSearchParams<{ year: string }>();
  const { state: auth } = useAuth();
  const router = useRouter();
  const username = auth.status === "ready" ? auth.username : null;
  const year = typeof param === "string" && /^\d{4}$/.test(param) ? Number(param) : null;
  const toStats = (username ? `/u/${username}?tab=stats` : "/home") as Href;

  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // The zero-based slide being shared, or null.
  const [sharing, setSharing] = useState<number | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace(toStats));

  useEffect(() => {
    if (year === null) {
      setState({ status: "closed" });
      return;
    }
    let stale = false;
    setState({ status: "loading" });
    getWrapped(supabase(), year).then(
      (wrapped) => {
        if (stale) return;
        const slides = wrappedSlides(wrapped);
        setState(slides.length === 0 ? { status: "closed" } : { status: "ready", slides });
      },
      (error) => {
        if (stale) return;
        setState({ status: error instanceof WrappedError ? "closed" : "failed" });
      },
    );
    return () => {
      stale = true;
    };
  }, [year, attempt]);

  useEffect(() => {
    if (state.status === "closed") router.replace(toStats);
  }, [state.status]);

  useEffect(() => {
    if (state.status === "ready" && year !== null) track("wrapped_opened", { year });
  }, [state.status, year]);

  // Hardware Back closes Wrapped (a share sheet over it takes the press first, as a modal).
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [toStats]);

  if (state.status === "ready" && year !== null) {
    return (
      <>
        <WrappedPlayer
          slides={state.slides}
          onClose={close}
          onShare={(index) => {
            track("wrapped_slide_shared", { slide: index + 1 });
            setSharing(index);
          }}
        />
        {sharing !== null ? (
          <CardShareSheet
            // A new slide is a new card: start from Story again.
            key={sharing}
            card={{ kind: "wrapped", year, slide: sharing + 1 }}
            path="/"
            open
            onClose={() => setSharing(null)}
          />
        ) : null}
      </>
    );
  }
  return (
    <Screen>
      {state.status === "failed" ? (
        <Unavailable onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <Loading label="Loading your Wrapped" />
      )}
    </Screen>
  );
}

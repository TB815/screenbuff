"use client";

import { identify } from "@screenbuff/analytics";
import { UIProvider } from "@screenbuff/ui";
import { useEffect, type ReactNode } from "react";
import { startPostHog } from "../lib/posthog";
import { createClient } from "../lib/supabase/browser";

export function Providers({ children }: { children: ReactNode }) {
  // Tells the e2e tests React is ready, so they don't type or click before the page is live.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  useEffect(() => {
    startPostHog();
    // Links analytics to the signed-in person's id, including after Google/Apple sign-in and
    // when an earlier session is picked up again. The id only: never the email.
    const { data } = createClient().auth.onAuthStateChange((_event, session) => {
      if (session) identify(session.user.id);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <UIProvider>{children}</UIProvider>;
}

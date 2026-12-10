"use client";

import { track } from "@screenbuff/analytics";
import { Button } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { WelcomeStep } from "../WelcomeStep";

/**
 * Setup step 3 (optional): offer to bring your history over. Setup is already finished when you
 * get here; this step only decides where you go next and tells us whether you skipped importing.
 */
export function ImportStep({ completedNow }: { completedNow: boolean }) {
  const router = useRouter();

  return (
    <WelcomeStep
      step={3}
      title="Coming from Letterboxd?"
      help="Bring your diary, ratings and watchlist with you. It takes a minute."
      actions={
        <>
          <Button
            label="Skip for now"
            variant="ghost"
            onPress={() => {
              // Once per person: not when someone already set up comes back to this page.
              if (completedNow) track("onboarding_completed", { skipped_import: true });
              // A full load, so the layout's nav bar sees that setup is finished.
              window.location.assign("/home");
            }}
          />
          <Button
            label="Import"
            onPress={() => {
              if (completedNow) track("onboarding_completed", { skipped_import: false });
              router.push("/settings/import?from=welcome");
            }}
          />
        </>
      }
    >
      {null}
    </WelcomeStep>
  );
}

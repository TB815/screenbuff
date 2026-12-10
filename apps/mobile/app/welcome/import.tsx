import { track } from "@screenbuff/analytics";
import { Button } from "@screenbuff/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { WelcomeStep } from "../../components/WelcomeStep";

/**
 * Setup step 3 (optional): offer to bring your history over. Setup is already finished when you
 * get here; this step only decides where you go next and tells us whether you skipped importing.
 * Same words and analytics as the web's ImportStep.
 */
export default function WelcomeImport() {
  const router = useRouter();
  // Set by the services step when this person has just finished setup (not someone revisiting).
  const { new: isNew } = useLocalSearchParams<{ new?: string }>();
  const completedNow = isNew === "1";

  return (
    <WelcomeStep
      step={3}
      title="Coming from Letterboxd?"
      help="Bring your diary, ratings and watchlist with you. It takes a minute."
      actions={
        <>
          <Button
            label="Import"
            onPress={() => {
              // Once per person: not when someone already set up comes back to this screen.
              if (completedNow) track("onboarding_completed", { skipped_import: false });
              router.replace("/settings/import?from=welcome");
            }}
          />
          <Button
            label="Skip for now"
            variant="ghost"
            onPress={() => {
              if (completedNow) track("onboarding_completed", { skipped_import: true });
              router.replace("/home");
            }}
          />
        </>
      }
    >
      {null}
    </WelcomeStep>
  );
}

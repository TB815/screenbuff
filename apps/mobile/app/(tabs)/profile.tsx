import { resetAnalytics, track } from "@screenbuff/analytics";
import { signOut } from "@screenbuff/db";
import { Button } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { YStack } from "tamagui";
import { ProfileView } from "../../components/ProfileView";
import { Scroller } from "../../components/Scroller";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

/**
 * Your own profile: the same as anyone's (/u/{username}), with its Profile and Diary tabs, plus
 * account settings and signing out at the bottom.
 */
export default function Profile() {
  const router = useRouter();
  const { state } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  // The gate keeps signed-out people out of this tab.
  if (state.status !== "ready" || !state.username) return null;

  async function handleSignOut() {
    setSigningOut(true);
    track("signed_out");
    resetAnalytics();
    try {
      // Falls back to this phone only when the server can't be reached, so the saved
      // session is always cleared. The gate sees it end and goes to the sign-in screen.
      await signOut(supabase());
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Scroller>
      <ProfileView
        username={state.username}
        viewerId={state.userId}
        footer={
          <YStack gap={12} paddingTop={8}>
            <Button
              label="Account settings"
              variant="secondary"
              onPress={() => router.push("/settings/account")}
            />
            <Button
              label="Sign out"
              variant="ghost"
              loading={signingOut}
              onPress={() => void handleSignOut()}
            />
          </YStack>
        }
      />
    </Scroller>
  );
}

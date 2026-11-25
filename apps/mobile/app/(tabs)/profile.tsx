import { resetAnalytics, track } from "@screenbuff/analytics";
import { signOut } from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { YStack } from "tamagui";
import { Scroller } from "../../components/Scroller";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

// A stand-in until your profile and diary screens are built. For now it holds the account
// settings and signing out, which used to sit on Home.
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
      <YStack gap={6}>
        <Heading>@{state.username}</Heading>
        <Body color="$textSoft">Your profile and diary will live here. More soon.</Body>
      </YStack>
      <YStack gap={12}>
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
    </Scroller>
  );
}

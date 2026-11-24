import { resetAnalytics, track } from "@screenbuff/analytics";
import { signOut } from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Page } from "../components/Page";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

export default function Home() {
  const router = useRouter();
  const { state } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  // The gate already keeps people without a username out; checking here too means Home
  // never shows without one, even for a moment.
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
    <Page>
      <Heading>Welcome, @{state.username}</Heading>
      <Body color="$textSoft">Your diary and feed will live here. More soon.</Body>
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
    </Page>
  );
}

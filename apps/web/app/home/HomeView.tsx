"use client";

import { resetAnalytics, track } from "@screenbuff/analytics";
import { signOut } from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "../../lib/supabase/browser";
import { Page } from "../components/Page";

export function HomeView({ username }: { username: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    track("signed_out");
    resetAnalytics();
    // Falls back to this browser only when the server can't be reached, so the session
    // cookie is always gone and "/" doesn't bounce back to Home.
    await signOut(createClient());
    window.location.assign("/");
  }

  return (
    <Page>
      <Heading>Welcome, @{username}</Heading>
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

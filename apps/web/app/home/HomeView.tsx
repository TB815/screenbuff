"use client";

import { resetAnalytics, track } from "@screenbuff/analytics";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "../../lib/supabase/browser";
import { Page } from "../components/Page";

export function HomeView({ username }: { username: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    track("signed_out");
    resetAnalytics();
    await createClient().auth.signOut();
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
        onPress={() => void signOut()}
      />
    </Page>
  );
}

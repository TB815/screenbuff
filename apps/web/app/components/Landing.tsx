"use client";

import { APP_TAGLINE } from "@screenbuff/config";
import { Body, Button, Wordmark } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { Page } from "./Page";

export function Landing() {
  const router = useRouter();
  return (
    <Page>
      <Wordmark size={64} />
      <Body fontSize={18} color="$textSoft">
        {APP_TAGLINE}
      </Body>
      <Button label="Get started" onPress={() => router.push("/sign-in")} />
    </Page>
  );
}

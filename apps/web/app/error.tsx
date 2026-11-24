"use client";

import * as Sentry from "@sentry/nextjs";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useEffect } from "react";
import { Page } from "./components/Page";

// Shown when a page can't load, most often because we couldn't reach the server
// (for example Home's profile check). Same words as the mobile app's offline screen.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <Page>
      <div role="alert" style={{ display: "contents" }}>
        <Heading>We can&apos;t connect right now</Heading>
        <Body color="$textSoft">Check your connection, then try again.</Body>
        {/* retry() loads the page again from the server, not just a re-render. */}
        <Button label="Try again" onPress={() => retry()} />
      </div>
    </Page>
  );
}

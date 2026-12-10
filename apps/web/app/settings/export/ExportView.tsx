"use client";

import { track } from "@screenbuff/analytics";
import { exportFileName, getMyExport } from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

/** /settings/export: builds the zip in the browser and saves it to the person's device. */
export function ExportView() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function download() {
    setBusy(true);
    setError(undefined);
    try {
      const zip = await getMyExport(createClient());
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = exportFileName(new Date().toISOString().slice(0, 10));
      document.body.append(link);
      link.click();
      link.remove();
      // Give the browser a moment to start the download before letting go of the file.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      track("data_exported");
    } catch {
      setError("We couldn't prepare your download. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={480}>
        <YStack gap={6}>
          <TextLink href="/settings/account" color="$textMuted">
            Your account
          </TextLink>
          <Heading render="h1" fontSize={32}>
            Download your data
          </Heading>
        </YStack>
        <Body>
          Everything you&apos;ve added to Screenbuff: your diary, reviews, lists and more, as
          spreadsheets and one JSON file.
        </Body>
        <YStack alignItems="flex-start">
          <Button label="Download my data" loading={busy} onPress={() => void download()} />
        </YStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
      </YStack>
    </Content>
  );
}

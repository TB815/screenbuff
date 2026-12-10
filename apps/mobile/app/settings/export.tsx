import { track } from "@screenbuff/analytics";
import { exportFileName, getMyExport } from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";

const FAILED_COPY = "We couldn't prepare your download. Try again in a moment.";

/**
 * Download your data: builds the zip on the phone, saves it in the cache folder, and opens the
 * share sheet (on an iPhone, "Save to Files" is in that sheet). Same words as the web's export page.
 */
export default function ExportScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function download() {
    setBusy(true);
    setError(undefined);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("sharing unavailable");
      const zip = await getMyExport(supabase());
      const file = new File(Paths.cache, exportFileName(new Date().toISOString().slice(0, 10)));
      // A second download on the same day replaces the first.
      if (file.exists) file.delete();
      file.create();
      await file.write(zip);
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/zip",
        UTI: "public.zip-archive",
        dialogTitle: "Save your Screenbuff data",
      });
      track("data_exported");
    } catch {
      setError(FAILED_COPY);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Download your data</Heading>
      <Body>
        Everything you&apos;ve added to Screenbuff: your diary, reviews, lists and more, as
        spreadsheets and one JSON file.
      </Body>
      <YStack>
        <Button label="Download my data" loading={busy} onPress={() => void download()} />
      </YStack>
      <ErrorText>{error}</ErrorText>
    </Scroller>
  );
}

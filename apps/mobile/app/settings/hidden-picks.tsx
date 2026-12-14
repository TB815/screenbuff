import { track } from "@screenbuff/analytics";
import { getHiddenPicks, unmarkPick, yearOf, type HiddenPick, type Loaded } from "@screenbuff/db";
import { Body, Heading, HiddenPickRow } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { HIDDEN_EMPTY, MARK_LABELS, PICK_FAILED } from "../../lib/picks";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

async function loadHidden(): Promise<Loaded<HiddenPick[]>> {
  return { status: "ok", data: await getHiddenPicks(supabase()) };
}

/** Everything marked Not interested or Already seen, each with Undo. */
export default function HiddenPicks() {
  const { loaded, retry } = useLoaded(loadHidden);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Hidden from picks</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? <HiddenList initial={loaded.data} /> : null}
    </Scroller>
  );
}

function HiddenList({ initial }: { initial: HiddenPick[] }) {
  const [hidden, setHidden] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function undo(item: HiddenPick) {
    setBusy(item.title.id);
    setError(null);
    try {
      await unmarkPick(supabase(), item.title.id);
      setHidden((current) => current.filter((h) => h.title.id !== item.title.id));
      track("pick_undone", { mark: item.mark });
    } catch {
      setError(PICK_FAILED);
    } finally {
      setBusy(null);
    }
  }

  return (
    <YStack gap={16}>
      <ErrorText>{error}</ErrorText>
      {hidden.length === 0 ? <Body color="$textMuted">{HIDDEN_EMPTY}</Body> : null}
      {hidden.map((item) => (
        <HiddenPickRow
          key={item.title.id}
          title={item.title.name}
          year={yearOf(item.title.release_date)}
          markLabel={MARK_LABELS[item.mark]}
          busy={busy === item.title.id}
          onUndo={() => void undo(item)}
        />
      ))}
    </YStack>
  );
}

import { track } from "@screenbuff/analytics";
import { addToWatchlist, removeFromWatchlist, type TitleDetail } from "@screenbuff/db";
import { Button } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { AddToListSheet } from "./AddToListSheet";
import { ErrorText } from "./ErrorText";

/** The title screen's "Watchlist" / "On your watchlist" toggle and "Add to list", side by side. */
export function ListActions({
  data,
  signedIn,
  onChanged,
}: {
  /** As just loaded. Logging the title takes it off the watchlist, so each load counts anew. */
  data: { title: TitleDetail; onWatchlist: boolean };
  signedIn: boolean;
  /** Loads the title again, replacing any load from before the change. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const { title } = data;
  const [on, setOn] = useState(data.onWatchlist);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);

  // A load that lands mid-save may be from before it, so it is left for the reload afterwards.
  const saving = useRef(false);
  useEffect(() => {
    if (!saving.current) setOn(data.onWatchlist);
  }, [data]);

  async function toggleWatchlist() {
    if (!signedIn) return router.push("/sign-in");
    const next = !on;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if (next) await addToWatchlist(supabase(), title.id);
      else await removeFromWatchlist(supabase(), title.id);
      setOn(next);
      if (next) {
        track("watchlist_added", { media_type: title.media_type === "tv" ? "tv" : "movie" });
      }
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
      setBusy(false);
      onChanged();
    }
  }

  return (
    <YStack gap={8}>
      <XStack gap={8} flexWrap="wrap">
        <YStack flexGrow={1}>
          <Button
            label={on ? "On your watchlist" : "Watchlist"}
            variant="secondary"
            loading={busy}
            onPress={() => void toggleWatchlist()}
          />
        </YStack>
        <YStack flexGrow={1}>
          <Button
            label="Add to list"
            variant="ghost"
            onPress={() => (signedIn ? setAdding(true) : router.push("/sign-in"))}
          />
        </YStack>
      </XStack>
      <ErrorText>{failed ? "We couldn't update your watchlist. Try again." : null}</ErrorText>
      {adding ? <AddToListSheet titleId={title.id} onClose={() => setAdding(false)} /> : null}
    </YStack>
  );
}

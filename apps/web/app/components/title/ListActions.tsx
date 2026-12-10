"use client";

import { track } from "@screenbuff/analytics";
import { addToWatchlist, removeFromWatchlist, type Log } from "@screenbuff/db";
import { Body, Button } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { AddToListDialog } from "../AddToListDialog";

/** The title page's "Watchlist" / "On your watchlist" toggle and "Add to list". */
export function ListActions({
  titleId,
  mediaType,
  signedIn,
  onWatchlist,
  myLogs,
}: {
  titleId: number;
  mediaType: "movie" | "tv";
  signedIn: boolean;
  /** From the server; logging the title takes it off, so this changes after a refresh. */
  onWatchlist: boolean;
  /** A new array with every refresh, which is how a refresh with the same `onWatchlist` is noticed. */
  myLogs: Log[];
}) {
  const router = useRouter();
  const [on, setOn] = useState(onWatchlist);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => setOn(onWatchlist), [onWatchlist, myLogs]);

  async function toggleWatchlist() {
    if (!signedIn) return router.push("/sign-in");
    const next = !on;
    setBusy(true);
    setFailed(false);
    try {
      if (next) await addToWatchlist(createClient(), titleId);
      else await removeFromWatchlist(createClient(), titleId);
      setOn(next);
      if (next) track("watchlist_added", { media_type: mediaType });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <YStack gap={8}>
      <Button
        label={on ? "On your watchlist" : "Watchlist"}
        variant="secondary"
        loading={busy}
        onPress={() => void toggleWatchlist()}
      />
      <Button
        label="Add to list"
        variant="ghost"
        onPress={() => (signedIn ? setAdding(true) : router.push("/sign-in"))}
      />
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t update your watchlist. Try again.
        </Body>
      ) : null}
      {adding ? <AddToListDialog titleId={titleId} onClose={() => setAdding(false)} /> : null}
    </YStack>
  );
}

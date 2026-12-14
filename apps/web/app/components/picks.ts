"use client";

// Shared by Home's picks row and /for-you: card wording, opening a pick, and hiding one.
import { track } from "@screenbuff/analytics";
import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  getMyPicks,
  kickPicks,
  markPick,
  pickReason,
  picksLimit,
  tapPick,
  watchLabel,
  yearOf,
  type PicksResult,
  type RecPick,
} from "@screenbuff/db";
import type { PickCardProps } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../../lib/supabase/browser";

export const PICK_FAILED = "Something went wrong. Try again.";

type Mark = "not_interested" | "already_seen";

/**
 * The picks for one row, kept in step as cards are hidden. `initial` is what the server loaded
 * (null when it couldn't). When the picks still need building, asks once for a build and
 * reloads once if one was made.
 */
export function usePicks(which: "home" | "bold", initial: PicksResult | null) {
  const router = useRouter();
  const [result, setResult] = useState(initial);
  // Cards hidden on this page, kept out even before the server agrees.
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const kicked = useRef(false);

  async function reload() {
    try {
      setResult(await getMyPicks(createClient(), which, picksLimit(which)));
    } catch {
      // Keep what's on screen; the next visit loads fresh picks.
    }
  }

  useEffect(() => {
    if (!initial?.needsBuild || kicked.current) return;
    kicked.current = true;
    let stale = false;
    void kickPicks(createClient()).then((state) => {
      if (state === "built" && !stale) void reload();
    });
    return () => {
      stale = true;
    };
    // Only once, for the picks the page opened with.
  }, []);

  const row = result?.row ?? (which === "bold" ? "bold" : "safe");

  function open(pick: RecPick) {
    void tapPick(createClient(), pick.title.id, row);
    track("pick_tapped", { row, media: pick.title.media_type === "tv" ? "tv" : "movie" });
    router.push(
      titlePath({
        media_type: pick.title.media_type === "tv" ? "tv" : "movie",
        tmdb_id: pick.title.tmdb_id,
        name: pick.title.name,
      }),
    );
  }

  async function hide(pick: RecPick, mark: Mark) {
    const id = pick.title.id;
    setError(null);
    setRemoved((s) => new Set(s).add(id));
    setBusy((s) => new Set(s).add(id));
    try {
      await markPick(createClient(), id, mark);
    } catch {
      setRemoved((s) => without(s, id));
      setError(PICK_FAILED);
      return;
    } finally {
      setBusy((s) => without(s, id));
    }
    track("pick_dismissed", { row, mark });
    // The next pick fills the gap.
    await reload();
  }

  const picks = (result?.picks ?? []).filter((p) => !removed.has(p.title.id));

  function cardProps(pick: RecPick): PickCardProps & { key: string } {
    const t = pick.title;
    return {
      key: `${t.media_type}:${t.tmdb_id}`,
      title: t.name,
      year: yearOf(t.release_date),
      kind: t.media_type === "tv" ? "tv" : "film",
      imageUrl: imageUrl(t.poster_path, "w342"),
      reason: pickReason(pick),
      watchLabel: watchLabel(pick.watch),
      onPress: () => open(pick),
      onNotInterested: () => void hide(pick, "not_interested"),
      onAlreadySeen: () => void hide(pick, "already_seen"),
      busy: busy.has(t.id),
    };
  }

  return { result, row, picks, error, cardProps };
}

function without(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const next = new Set(set);
  next.delete(id);
  return next;
}

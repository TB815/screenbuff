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
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { noneRemoved, PICK_FAILED, visiblePicks, withId, withoutId } from "../../lib/picks";

type Mark = "not_interested" | "already_seen";

/**
 * The picks for one row (Home's, or the bold page's), kept in step as cards are hidden. Loads each
 * time the screen comes into view. `result` is null until the first answer, and stays null if
 * it couldn't load. When the picks still need building, asks once for a build and reloads once
 * if one was made.
 */
export function usePicks(which: "home" | "bold") {
  const router = useRouter();
  const [result, setResult] = useState<PicksResult | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Cards hidden on this screen, kept out even before the server agrees.
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const kicked = useRef(false);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const mine = ++run.current;
    try {
      const next = await getMyPicks(supabase(), which, picksLimit(which));
      if (mine === run.current && mounted.current) setResult(next);
    } catch (e) {
      // Keep what's on screen; the next visit loads fresh picks.
      console.warn("Couldn't load picks", e instanceof Error ? e.message : "");
    } finally {
      if (mounted.current) setLoaded(true);
    }
  }, [which]);

  // Tracked apart from `kicked`, so a remount can't drop the reload after a build.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Coming back into view (say after an Undo in Hidden from picks): start from what the
      // server says. Not cleared inside load(), so a load overlapping a hide can't bring the card back.
      setRemoved(noneRemoved());
      void load();
    }, [load]),
  );

  const needsBuild = result?.needsBuild === true;
  useEffect(() => {
    if (!needsBuild || kicked.current) return;
    kicked.current = true;
    void kickPicks(supabase()).then((state) => {
      if (state === "built" && mounted.current) void load();
      else if (state === "failed") console.warn("Couldn't build picks");
    });
  }, [needsBuild, load]);

  const row = result?.row ?? (which === "bold" ? "bold" : "safe");

  function open(pick: RecPick) {
    const media = pick.title.media_type === "tv" ? "tv" : "movie";
    void tapPick(supabase(), pick.title.id, row);
    track("pick_tapped", { row, media });
    router.push(
      titlePath({ media_type: media, tmdb_id: pick.title.tmdb_id, name: pick.title.name }),
    );
  }

  async function hide(pick: RecPick, mark: Mark) {
    const id = pick.title.id;
    setError(null);
    setRemoved((s) => withId(s, id));
    setBusy((s) => withId(s, id));
    try {
      await markPick(supabase(), id, mark);
    } catch {
      if (mounted.current) {
        setRemoved((s) => withoutId(s, id));
        setError(PICK_FAILED);
      }
      return;
    } finally {
      if (mounted.current) setBusy((s) => withoutId(s, id));
    }
    track("pick_dismissed", { row, mark });
    // The next pick fills the gap.
    await load();
  }

  const picks = visiblePicks(result?.picks ?? [], removed);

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

  return { result, loaded, row, picks, error, cardProps, reload: load };
}

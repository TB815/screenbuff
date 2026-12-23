import type { Loaded } from "@screenbuff/db";
import { useFocusEffect } from "expo-router";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useAuth } from "./auth";
import { personFrom } from "./auth-state";
import { createLoader, loadAs, shown } from "./loaded-state";
import { supabase } from "./supabase";

/**
 * Loads what a screen shows each time it comes into view, once it is known who is signed in.
 * `loaded` is null until the first answer (and again whenever `load` changes, so wrap it in
 * useCallback, or someone else signs in). A refresh that fails keeps what is showing. `reload`
 * resolves once the newest answer is in; `retry` starts over, for "Try again"; `change` puts
 * something just saved on screen, in place of a reload that is still on its way.
 */
export function useLoaded<T>(load: () => Promise<Loaded<T>>) {
  const userId = personFrom(useAuth().state);
  const [loader] = useState(() => createLoader<T>());
  const state = useSyncExternalStore(loader.subscribe, loader.get);

  const reload = useCallback(async (): Promise<void> => {
    // Not known yet: this runs again, from the effect below, once it is.
    if (userId === undefined) return;
    await loader.load({ load, userId }, () => loadAs(supabase(), userId, load));
  }, [loader, load, userId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const retry = useCallback(() => {
    loader.clear();
    void reload();
  }, [loader, reload]);

  const change = useCallback(
    (edit: (data: T) => T) => {
      if (userId !== undefined) loader.change({ load, userId }, edit);
    },
    [loader, load, userId],
  );

  return {
    loaded: userId === undefined ? null : shown(state, load, userId),
    reload,
    retry,
    change,
  };
}

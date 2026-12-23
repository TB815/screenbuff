import type { Loaded } from "@screenbuff/db";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useAuth } from "./auth";
import { changed, loadAs, type LoadedState, shown, withAnswer } from "./loaded-state";
import { supabase } from "./supabase";

/**
 * Loads what a screen shows each time it comes into view. `loaded` is null until the first answer
 * (and again whenever `load` changes, so wrap it in useCallback, or someone else signs in). A refresh
 * that fails keeps what is showing. `reload` resolves once the newest answer is in; `retry` starts
 * over, for "Try again"; `change` puts something just saved on screen before a reload.
 */
export function useLoaded<T>(load: () => Promise<Loaded<T>>) {
  const auth = useAuth().state;
  const userId = auth.status === "ready" ? auth.userId : null;
  const [state, setState] = useState<LoadedState<T> | null>(null);
  const run = useRef(0);
  const newest = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback((): Promise<void> => {
    const mine = ++run.current;
    const work = async () => {
      const value = await loadAs(supabase(), userId, load);
      // Something newer is loading: wait for that instead.
      if (mine !== run.current) return newest.current;
      setState((current) => withAnswer(current, { load, userId, value }));
    };
    newest.current = work();
    return newest.current;
  }, [load, userId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const retry = useCallback(() => {
    setState(null);
    void reload();
  }, [reload]);

  const change = useCallback(
    (edit: (data: T) => T) => setState((current) => changed(current, load, userId, edit)),
    [load, userId],
  );

  return { loaded: shown(state, load, userId), reload, retry, change };
}

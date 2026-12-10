import type { Loaded } from "@screenbuff/db";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

/**
 * Loads what a screen shows each time it comes into view. `loaded` is null until the first answer
 * (and again whenever `load` changes, so wrap it in useCallback). A refresh that fails keeps what
 * is showing. `reload` resolves once the newest answer is in; `retry` starts over, for "Try again".
 */
export function useLoaded<T>(load: () => Promise<Loaded<T>>) {
  const [state, setState] = useState<{ load: typeof load; value: Loaded<T> } | null>(null);
  const run = useRef(0);
  const newest = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback((): Promise<void> => {
    const mine = ++run.current;
    const work = async () => {
      const next = await load().catch((): Loaded<T> => ({ status: "unavailable" }));
      // Something newer is loading: wait for that instead.
      if (mine !== run.current) return newest.current;
      setState((current) =>
        next.status === "unavailable" && current?.load === load && current.value.status === "ok"
          ? current
          : { load, value: next },
      );
    };
    newest.current = work();
    return newest.current;
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const retry = useCallback(() => {
    setState(null);
    void reload();
  }, [reload]);

  return { loaded: state?.load === load ? state.value : null, reload, retry };
}

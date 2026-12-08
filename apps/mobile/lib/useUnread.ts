import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { countUnread } from "./unread";

/** Unread notifications, counted each time the screen comes into view. Null when we can't tell. */
export function useUnread() {
  const [unread, setUnread] = useState<number | null>(null);
  const run = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++run.current;
    const count = await countUnread();
    if (mine === run.current) setUnread(count);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { unread, reload };
}

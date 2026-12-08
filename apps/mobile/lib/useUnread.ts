import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { countUnread } from "./unread";

/**
 * One person's unread notifications, counted each time the screen comes into view. Null when we
 * can't tell, and until the count is in for a new account.
 */
export function useUnread(userId: string | null) {
  const [counted, setCounted] = useState<{ userId: string; unread: number | null } | null>(null);
  const run = useRef(0);

  const reload = useCallback(async () => {
    if (!userId) return;
    const mine = ++run.current;
    const count = await countUnread();
    if (mine === run.current) setCounted({ userId, unread: count });
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { unread: counted && counted.userId === userId ? counted.unread : null, reload };
}

"use client";

import { track } from "@screenbuff/analytics";
import { FollowError, followUser, unfollowUser } from "@screenbuff/db";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "../../../lib/supabase/browser";

export type FollowButtonState = "none" | "pending" | "accepted";

/** What to say when a follow change fails. */
function followErrorCopy(error: unknown): string {
  if (error instanceof FollowError) {
    switch (error.reason) {
      case "user_not_found":
        return "This account no longer exists.";
      default:
        break;
    }
  }
  return "We couldn't update that just now. Try again.";
}

/**
 * The Follow button's behaviour: Follow follows (or asks, for a private account), Requested takes
 * the request back, and Following asks "Unfollow?" first. Signed-out visitors go to sign-in.
 * After each change the page reloads its data, so the counts and private content catch up.
 */
export function useFollow(username: string, initial: FollowButtonState, signedIn: boolean) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The server's answer wins when the page reloads (say, the request was approved meanwhile).
  useEffect(() => setState(initial), [initial]);

  async function run(action: () => Promise<FollowButtonState>) {
    setBusy(true);
    setError(null);
    try {
      setState(await action());
      router.refresh();
    } catch (e) {
      setError(followErrorCopy(e));
    } finally {
      setBusy(false);
    }
  }

  const unfollow = async (): Promise<FollowButtonState> => {
    await unfollowUser(createClient(), username);
    return "none";
  };

  function press() {
    if (busy) return;
    if (!signedIn) {
      router.push("/sign-in");
      return;
    }
    if (state === "accepted") {
      setConfirming(true);
      return;
    }
    if (state === "pending") {
      void run(unfollow);
      return;
    }
    void run(async () => {
      const result = await followUser(createClient(), username);
      track("user_followed");
      return result;
    });
  }

  function confirmUnfollow() {
    setConfirming(false);
    void run(unfollow);
  }

  return {
    state,
    busy,
    error,
    press,
    confirming,
    confirmUnfollow,
    cancelUnfollow: () => setConfirming(false),
  };
}

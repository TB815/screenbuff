"use client";

import { track } from "@screenbuff/analytics";
import { followUser, unfollowUser } from "@screenbuff/db";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "../../../lib/supabase/browser";

export type FollowButtonState = "none" | "pending" | "accepted";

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
  const [failed, setFailed] = useState(false);

  // The server's answer wins when the page reloads (say, the request was approved meanwhile).
  useEffect(() => setState(initial), [initial]);

  async function run(action: () => Promise<FollowButtonState>) {
    setBusy(true);
    setFailed(false);
    try {
      setState(await action());
      router.refresh();
    } catch {
      setFailed(true);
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
    failed,
    press,
    confirming,
    confirmUnfollow,
    cancelUnfollow: () => setConfirming(false),
  };
}

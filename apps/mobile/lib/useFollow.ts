import { track } from "@screenbuff/analytics";
import { followErrorCopy, followUser, unfollowUser } from "@screenbuff/db";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type FollowButtonState = "none" | "pending" | "accepted";

/**
 * The Follow button's behaviour, as on the web: Follow follows (or asks, for a private account),
 * Requested takes the request back, and Following asks "Unfollow?" first. Signed-out people sign in.
 * `onChanged` reloads the profile, so the counts and private content catch up.
 */
export function useFollow(
  username: string,
  initial: FollowButtonState,
  signedIn: boolean,
  onChanged: () => void,
) {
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
      onChanged();
    } catch (e) {
      setError(followErrorCopy(e));
    } finally {
      setBusy(false);
    }
  }

  const unfollow = async (): Promise<FollowButtonState> => {
    await unfollowUser(supabase(), username);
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
      const result = await followUser(supabase(), username);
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

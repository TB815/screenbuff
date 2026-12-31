import { resetAnalytics } from "@screenbuff/analytics";
import { deleteMyAccount, joinScreenbuff, type Birth } from "@screenbuff/db";
import { Body, JoinForm } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Page } from "../../components/Page";
import { useAuth } from "../../lib/auth";
import { isJoinPaused, pauseJoin } from "../../lib/join-pause";
import { supabase } from "../../lib/supabase";
import { useOpenLink } from "../../lib/useOpenLink";

/** The join step. The gate sends people here until they have agreed, and on from here afterwards. */
export default function Start() {
  const router = useRouter();
  const openLink = useOpenLink();
  const { state, refreshProfile } = useAuth();
  const existing = state.status === "ready" && state.username !== null;
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string>();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      if (!(await isJoinPaused())) return setOpen(true);
      // Signing up again after being too young, on the same phone: the new, empty account goes too.
      // An account that was already in use is only signed out, which /join-closed does.
      if (!existing) await deleteMyAccount(supabase()).catch(() => undefined);
      router.replace("/join-closed");
    })();
  }, [existing, router]);

  async function join(birth: Birth): Promise<boolean> {
    if ((await joinScreenbuff(supabase(), birth)) === "joined") {
      // The gate knows the next step as soon as this answers.
      await refreshProfile();
      return true;
    }
    await pauseJoin();
    router.replace("/join-closed");
    return true;
  }

  async function leave() {
    setLeaving(true);
    setLeaveError(undefined);
    try {
      await deleteMyAccount(supabase());
    } catch {
      setLeaving(false);
      setLeaveError("We couldn't delete your account just now. Try again in a moment.");
      return;
    }
    resetAnalytics();
    // The gate goes to sign-in.
    await supabase().auth.signOut({ scope: "local" });
  }

  return (
    <Page>
      {open ? (
        <JoinForm
          existing={existing}
          onJoin={join}
          onLink={openLink}
          onLeave={() => void leave()}
          leaving={leaving}
          leaveError={leaveError}
        />
      ) : (
        <Body role="status" color="$textSoft">
          One moment…
        </Body>
      )}
    </Page>
  );
}

"use client";

import { resetAnalytics } from "@screenbuff/analytics";
import {
  deleteMyAccount,
  JOIN_PAUSE_KEY,
  joinPaused,
  joinScreenbuff,
  type Birth,
} from "@screenbuff/db";
import { Body, JoinForm } from "@screenbuff/ui";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../../../lib/supabase/browser";
import { Page } from "../../components/Page";

function readPause(): string | null {
  try {
    return localStorage.getItem(JOIN_PAUSE_KEY);
  } catch {
    return null;
  }
}

/** Signs out on this device and goes to `path`, with a full page load so the server sees it too. */
async function leaveTo(path: string) {
  resetAnalytics();
  await createClient().auth.signOut({ scope: "local" });
  window.location.assign(path);
}

export function StartForm({ existing }: { existing: boolean }) {
  // null until we know whether the question is closed on this device.
  const [open, setOpen] = useState<boolean | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string>();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!joinPaused(readPause(), Date.now())) {
      setOpen(true);
      return;
    }
    setOpen(false);
    // Signing up again after being too young, on the same device: the new, empty account goes too.
    // An account that was already in use is only signed out.
    void (
      existing ? Promise.resolve() : deleteMyAccount(createClient()).catch(() => undefined)
    ).then(() => leaveTo("/join-closed"));
  }, [existing]);

  async function join(birth: Birth): Promise<boolean> {
    if ((await joinScreenbuff(createClient(), birth)) === "joined") {
      // A full page load: proxy.ts knows the next step.
      window.location.assign("/home");
      return true;
    }
    try {
      localStorage.setItem(JOIN_PAUSE_KEY, String(Date.now()));
    } catch {
      // Storage is blocked: the account is gone either way.
    }
    await leaveTo("/join-closed");
    return true;
  }

  async function leave() {
    setLeaving(true);
    setLeaveError(undefined);
    try {
      await deleteMyAccount(createClient());
    } catch {
      setLeaving(false);
      setLeaveError("We couldn't delete your account just now. Try again in a moment.");
      return;
    }
    await leaveTo("/");
  }

  return (
    <Page>
      {open ? (
        <JoinForm
          existing={existing}
          onJoin={join}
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

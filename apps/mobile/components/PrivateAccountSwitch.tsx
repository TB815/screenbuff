import { getMyProfile, setAccountPrivate, type Loaded } from "@screenbuff/db";
import { Body, Skeleton, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { useLoaded } from "../lib/useLoaded";
import { ErrorText } from "./ErrorText";
import { Unavailable } from "./LoadStates";

async function loadIsPrivate(): Promise<Loaded<boolean>> {
  const me = await getMyProfile(supabase());
  return me ? { status: "ok", data: me.is_private } : { status: "unavailable" };
}

/** The "Private account" switch, once we know how it is set now. */
export function PrivateAccountSwitch() {
  const { loaded, retry } = useLoaded(loadIsPrivate);
  if (loaded === null) return <Skeleton width="100%" height={44} />;
  if (loaded.status !== "ok") return <Unavailable onRetry={retry} />;
  return <Toggle initial={loaded.data} />;
}

/** It flips straight away and flips back if the save fails. */
function Toggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [failed, setFailed] = useState(false);

  async function change(next: boolean) {
    setOn(next);
    setFailed(false);
    try {
      await setAccountPrivate(supabase(), next);
    } catch {
      setOn(!next);
      setFailed(true);
    }
  }

  return (
    <YStack gap={4}>
      <Switch label="Private account" checked={on} onChange={(next) => void change(next)} />
      <Body color="$textSoft">Only people you approve can see your activity.</Body>
      <ErrorText>{failed ? "We couldn't save that just now. Try again." : null}</ErrorText>
    </YStack>
  );
}

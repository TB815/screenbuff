import {
  getNotificationSettings,
  NOTIFICATION_KINDS,
  NOTIFICATION_LABELS,
  setNotificationSetting,
  type Loaded,
  type NotificationKind,
} from "@screenbuff/db";
import { Heading, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

type Settings = Record<NotificationKind, boolean>;

async function loadSettings(): Promise<Loaded<Settings>> {
  return { status: "ok", data: await getNotificationSettings(supabase()) };
}

/** One switch per kind of notification, shown once we know how they are set now. */
export default function NotificationSettings() {
  const { loaded, retry } = useLoaded(loadSettings);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Notifications</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? <Switches initial={loaded.data} /> : null}
    </Scroller>
  );
}

/** Each flips straight away, and flips back if its save fails. */
function Switches({ initial }: { initial: Settings }) {
  const [settings, setSettings] = useState(initial);
  const [failed, setFailed] = useState(false);

  async function change(kind: NotificationKind, enabled: boolean) {
    setSettings((current) => ({ ...current, [kind]: enabled }));
    setFailed(false);
    try {
      await setNotificationSetting(supabase(), kind, enabled);
    } catch {
      setSettings((current) => ({ ...current, [kind]: !enabled }));
      setFailed(true);
    }
  }

  return (
    <YStack gap={8}>
      {NOTIFICATION_KINDS.map((kind) => (
        <Switch
          key={kind}
          label={NOTIFICATION_LABELS[kind]}
          checked={settings[kind]}
          onChange={(enabled) => void change(kind, enabled)}
        />
      ))}
      <ErrorText>{failed ? "We couldn't save that just now. Try again." : null}</ErrorText>
    </YStack>
  );
}

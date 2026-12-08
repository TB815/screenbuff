"use client";

import {
  NOTIFICATION_KINDS,
  NOTIFICATION_LABELS,
  setNotificationSetting,
  type NotificationKind,
} from "@screenbuff/db";
import { Body, Heading, Switch } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

/** /settings/notifications: one switch per kind of notification. Each flips back if its save fails. */
export function NotificationSettingsView({
  initial,
}: {
  initial: Record<NotificationKind, boolean>;
}) {
  const [settings, setSettings] = useState(initial);
  const [failed, setFailed] = useState(false);

  async function change(kind: NotificationKind, enabled: boolean) {
    setSettings((current) => ({ ...current, [kind]: enabled }));
    setFailed(false);
    try {
      await setNotificationSetting(createClient(), kind, enabled);
    } catch {
      setSettings((current) => ({ ...current, [kind]: !enabled }));
      setFailed(true);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={480}>
        <YStack gap={6}>
          <TextLink href="/settings/account" color="$textMuted">
            Your account
          </TextLink>
          <Heading render="h1" fontSize={32}>
            Notifications
          </Heading>
        </YStack>
        <YStack>
          {NOTIFICATION_KINDS.map((kind) => (
            <Switch
              key={kind}
              label={NOTIFICATION_LABELS[kind]}
              checked={settings[kind]}
              onChange={(enabled) => void change(kind, enabled)}
            />
          ))}
        </YStack>
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t save that just now. Try again.
          </Body>
        ) : null}
      </YStack>
    </Content>
  );
}

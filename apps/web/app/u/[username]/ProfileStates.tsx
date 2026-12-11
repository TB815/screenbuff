"use client";

import { track } from "@screenbuff/analytics";
import { blockUser, muteUser, unblockUser } from "@screenbuff/db";
import { ActionMenu, Body, ProfileHeader } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { ReportFlow } from "../../components/safety";

const noop = () => {};
const header = {
  followState: "none",
  onFollow: noop,
  followers: 0,
  following: 0,
  onOpenFollowers: noop,
  onOpenFollowing: noop,
} as const;

/** "They blocked you", "suspended" and "no such person" all look like this. */
export function UnavailableProfile() {
  return (
    <Content>
      <ProfileHeader name="" state="unavailable" {...header} />
    </Content>
  );
}

/** You blocked them: just their name, with Unblock. */
export function BlockedProfile({
  username,
  displayName,
  avatarUrl,
}: {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function unblock() {
    setError(null);
    try {
      await unblockUser(createClient(), username);
    } catch {
      setError("We couldn't unblock them. Try again.");
      return;
    }
    router.refresh();
  }

  return (
    <Content>
      <YStack gap={12}>
        <ProfileHeader
          name={displayName || `@${username}`}
          handle={username}
          avatarUrl={avatarUrl}
          state="blocked_by_me"
          onUnblock={() => void unblock()}
          {...header}
        />
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
      </YStack>
    </Content>
  );
}

/** The "⋯" menu on someone else's profile: Report, Mute, Block. */
export function ProfileMenu({ username, name }: { username: string; name: string }) {
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function person(action: "mute" | "block") {
    setError(null);
    try {
      const client = createClient();
      if (action === "mute") await muteUser(client, username);
      else await blockUser(client, username);
    } catch {
      setError("That didn't work. Try again.");
      return;
    }
    track(action === "mute" ? "user_muted" : "user_blocked");
    router.refresh();
  }

  return (
    <XStack alignItems="center" gap={8}>
      <ActionMenu
        label={`More actions for ${name}`}
        title={name}
        items={[
          { id: "report", label: "Report", icon: "flag", onPress: () => setReporting(true) },
          { id: "mute", label: "Mute", icon: "eye-off", onPress: () => void person("mute") },
          {
            id: "block",
            label: "Block",
            icon: "x",
            destructive: true,
            onPress: () => void person("block"),
          },
        ]}
      />
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      {reporting ? (
        <ReportFlow
          subject={{
            target: { kind: "profile", username },
            authorName: name,
            authorUsername: username,
          }}
          onClose={() => setReporting(false)}
        />
      ) : null}
    </XStack>
  );
}

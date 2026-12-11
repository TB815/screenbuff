import { track } from "@screenbuff/analytics";
import { blockUser, muteUser, unblockUser } from "@screenbuff/db";
import { ActionMenu, ProfileHeader } from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { ErrorText } from "../ErrorText";
import { ReportFlow } from "../safety";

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
  return <ProfileHeader name="" state="unavailable" {...header} />;
}

/** You blocked them: just their name, with Unblock. */
export function BlockedProfile({
  username,
  displayName,
  avatarUrl,
  onChanged,
}: {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  onChanged: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function unblock() {
    setError(null);
    try {
      await unblockUser(supabase(), username);
    } catch {
      setError("We couldn't unblock them. Try again.");
      return;
    }
    onChanged();
  }

  return (
    <YStack gap={12}>
      <ProfileHeader
        name={displayName || `@${username}`}
        handle={username}
        avatarUrl={avatarUrl}
        state="blocked_by_me"
        onUnblock={() => void unblock()}
        {...header}
      />
      <ErrorText>{error}</ErrorText>
    </YStack>
  );
}

/** The "⋯" menu on someone else's profile: Report, Mute, Block. */
export function ProfileMenu({
  username,
  name,
  onChanged,
}: {
  username: string;
  name: string;
  onChanged: () => void;
}) {
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function person(action: "mute" | "block") {
    setError(null);
    try {
      const client = supabase();
      if (action === "mute") await muteUser(client, username);
      else await blockUser(client, username);
    } catch {
      setError("That didn't work. Try again.");
      return;
    }
    track(action === "mute" ? "user_muted" : "user_blocked");
    onChanged();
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
      <ErrorText>{error}</ErrorText>
      {reporting ? (
        <ReportFlow
          subject={{
            target: { kind: "profile", username },
            authorName: name,
            authorUsername: username,
          }}
          onClose={() => setReporting(false)}
          onChanged={onChanged}
        />
      ) : null}
    </XStack>
  );
}

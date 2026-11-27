"use client";

import {
  inviteCollaborator,
  listErrorCopy,
  listFollowers,
  listFollowing,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, SearchField, Sheet, UserRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

/** Friends are people who follow you and whom you follow back. (The first page of each.) */
async function loadFriends(ownerId: string): Promise<Person[]> {
  const client = createClient();
  const [followers, following] = await Promise.all([
    listFollowers(client, ownerId),
    listFollowing(client, ownerId),
  ]);
  const followerIds = new Set(followers.map((u) => u.id));
  return following.filter((u) => followerIds.has(u.id));
}

/** "Invite a friend": search your friends and invite them to add to the list. */
export function InviteDialog({
  listId,
  ownerId,
  memberIds,
  invitedIds,
  onClose,
}: {
  listId: number;
  ownerId: string;
  /** Already collaborating: left out. */
  memberIds: Set<string>;
  /** Invited and not answered yet: shown as "Invited". */
  invitedIds: Set<string>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [friends, setFriends] = useState<Person[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [text, setText] = useState("");
  const [invited, setInvited] = useState(invitedIds);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    loadFriends(ownerId)
      .then((found) => !stale && setFriends(found))
      .catch(() => !stale && setLoadFailed(true));
    return () => {
      stale = true;
    };
  }, [ownerId]);

  const shown = useMemo(() => {
    const q = text.trim().toLowerCase().replace(/^@/, "");
    return (friends ?? []).filter(
      (f) =>
        !memberIds.has(f.id) &&
        (!q || f.username?.toLowerCase().includes(q) || f.display_name?.toLowerCase().includes(q)),
    );
  }, [friends, text, memberIds]);

  async function invite(friend: Person) {
    if (!friend.username) return;
    setBusy(friend.id);
    setError(null);
    try {
      await inviteCollaborator(createClient(), listId, friend.username);
      setInvited((current) => new Set(current).add(friend.id));
      router.refresh();
    } catch (e) {
      setError(listErrorCopy(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet open title="Invite a friend" onClose={onClose}>
      <YStack gap={12} paddingTop={8}>
        <Body color="$textMuted">
          Friends are people who follow you and whom you follow. They can add titles once they
          accept.
        </Body>
        <SearchField
          value={text}
          onChangeText={setText}
          label="Search your friends"
          placeholder="Search your friends"
        />
        {loadFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load your friends. Try again in a minute.
          </Body>
        ) : friends === null ? (
          <Body color="$textMuted">Loading your friends…</Body>
        ) : shown.length === 0 ? (
          <Body color="$textMuted">
            {friends.length === 0 ? "No friends to invite yet." : "No friends match that."}
          </Body>
        ) : (
          <YStack>
            {shown.map((f) => (
              <UserRow
                key={f.id}
                username={f.username ?? ""}
                displayName={f.display_name}
                avatarUrl={f.avatar_url}
                href={`/u/${encodeURIComponent(f.username ?? "")}`}
                trailing={
                  invited.has(f.id) ? (
                    <Body color="$textMuted">Invited</Body>
                  ) : (
                    <Button
                      label="Invite"
                      accessibilityLabel={`Invite @${f.username}`}
                      variant="secondary"
                      loading={busy === f.id}
                      disabled={busy !== null}
                      onPress={() => void invite(f)}
                    />
                  )
                }
              />
            ))}
          </YStack>
        )}
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
      </YStack>
    </Sheet>
  );
}

"use client";

import {
  inviteCollaborator,
  ListError,
  listErrorCopy,
  listFollowers,
  listFollowing,
  validateUsername,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, SearchField, Sheet, UserRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

/** Friends follow each other. Only the newest 50 each way are checked, so these are suggestions. */
async function loadFriends(ownerId: string): Promise<Person[]> {
  const client = createClient();
  const [followers, following] = await Promise.all([
    listFollowers(client, ownerId),
    listFollowing(client, ownerId),
  ]);
  const followerIds = new Set(followers.map((u) => u.id));
  return following.filter((u) => followerIds.has(u.id));
}

const namesOf = (people: Person[]) => new Set(people.map((p) => p.username?.toLowerCase() ?? ""));

function inviteErrorCopy(error: unknown): string {
  // Here it is usually a typing mistake, not a deleted account.
  if (error instanceof ListError && error.reason === "user_not_found") {
    return "There's no account with that username.";
  }
  return listErrorCopy(error);
}

/**
 * "Invite a friend": suggests friends as you type, and offers to invite any full username
 * (the database checks that they are a friend).
 */
export function InviteDialog({
  listId,
  owner,
  members,
  pending,
  onClose,
}: {
  listId: number;
  owner: { id: string; username: string };
  /** Already collaborating: not offered. */
  members: Person[];
  /** Invited and not answered yet: shown as "Invited". */
  pending: Person[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [friends, setFriends] = useState<Person[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [text, setText] = useState("");
  // Lowercase usernames.
  const [invited, setInvited] = useState(() => namesOf(pending));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    loadFriends(owner.id)
      .then((found) => !stale && setFriends(found))
      .catch(() => !stale && setLoadFailed(true));
    return () => {
      stale = true;
    };
  }, [owner.id]);

  const query = text.trim().toLowerCase().replace(/^@/, "");
  const memberNames = useMemo(() => namesOf(members), [members]);
  const shown = (friends ?? []).filter(
    (f) =>
      !memberNames.has(f.username?.toLowerCase() ?? "") &&
      (!query ||
        f.username?.toLowerCase().includes(query) ||
        f.display_name?.toLowerCase().includes(query)),
  );
  const loading = friends === null && !loadFailed;
  const isMember = memberNames.has(query);
  // A full username that isn't already suggested.
  const typed =
    !loading &&
    validateUsername(query).ok &&
    !isMember &&
    query !== owner.username.toLowerCase() &&
    !namesOf(shown).has(query)
      ? query
      : null;

  async function invite(username: string) {
    const name = username.toLowerCase();
    setBusy(name);
    setError(null);
    try {
      await inviteCollaborator(createClient(), listId, username);
      setInvited((current) => new Set(current).add(name));
      router.refresh();
    } catch (e) {
      setError(inviteErrorCopy(e));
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
          onChangeText={(next) => {
            setText(next);
            setError(null);
          }}
          label="Search your friends"
          placeholder="Name or username"
        />
        {loadFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load suggestions. You can still type a username.
          </Body>
        ) : loading ? (
          <Body color="$textMuted">Loading your friends…</Body>
        ) : isMember ? (
          <Body color="$textMuted">{`@${query} is already on this list.`}</Body>
        ) : shown.length === 0 && !typed ? (
          <Body color="$textMuted">
            {query
              ? "No suggestions for that. Type a full username to invite them."
              : "No suggestions yet. Type a username to invite someone."}
          </Body>
        ) : null}
        {shown.length > 0 ? (
          <YStack>
            {shown.map((f) => (
              <UserRow
                key={f.id}
                username={f.username ?? ""}
                displayName={f.display_name}
                avatarUrl={f.avatar_url}
                href={`/u/${encodeURIComponent(f.username ?? "")}`}
                trailing={
                  invited.has(f.username?.toLowerCase() ?? "") ? (
                    <Body color="$textMuted">Invited</Body>
                  ) : (
                    <Button
                      label="Invite"
                      accessibilityLabel={`Invite @${f.username}`}
                      variant="secondary"
                      loading={busy === f.username?.toLowerCase()}
                      disabled={busy !== null}
                      onPress={() => void invite(f.username ?? "")}
                    />
                  )
                }
              />
            ))}
          </YStack>
        ) : null}
        {typed && invited.has(typed) ? (
          <Body color="$textMuted">{`Invited @${typed}`}</Body>
        ) : typed ? (
          <Button
            label={`Invite @${typed}`}
            variant="secondary"
            loading={busy === typed}
            disabled={busy !== null}
            onPress={() => void invite(typed)}
          />
        ) : null}
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
      </YStack>
    </Sheet>
  );
}

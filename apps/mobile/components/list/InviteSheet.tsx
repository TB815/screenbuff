import {
  inviteChoices,
  inviteCollaborator,
  inviteErrorCopy,
  listFriends,
  usernamesOf,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, SearchField, Sheet, UserRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { ErrorText } from "../ErrorText";

/**
 * "Invite a friend": suggests friends as you type, and offers to invite any full username
 * (the database checks that they are a friend).
 */
export function InviteSheet({
  listId,
  owner,
  members,
  pending,
  onInvited,
  onClose,
}: {
  listId: number;
  owner: { id: string; username: string };
  /** Already collaborating: not offered. */
  members: Person[];
  /** Invited and not answered yet: shown as "Invited". */
  pending: Person[];
  onInvited: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [friends, setFriends] = useState<Person[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [text, setText] = useState("");
  // Lowercase usernames.
  const [invited, setInvited] = useState(() => usernamesOf(pending));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    listFriends(supabase(), owner.id)
      .then((found) => !stale && setFriends(found))
      .catch(() => !stale && setLoadFailed(true));
    return () => {
      stale = true;
    };
  }, [owner.id]);

  const loading = friends === null && !loadFailed;
  // Without the suggestions, a full username can still be typed.
  const { query, shown, isMember, typed } = inviteChoices({
    text,
    friends: loadFailed ? [] : friends,
    members,
    ownerUsername: owner.username,
  });

  async function invite(username: string) {
    const name = username.toLowerCase();
    setBusy(name);
    setError(null);
    try {
      await inviteCollaborator(supabase(), listId, username);
      setInvited((current) => new Set(current).add(name));
      onInvited();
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
                href={`/u/${f.username}`}
                onPress={() => {
                  onClose();
                  router.push(`/u/${f.username}`);
                }}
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
        <ErrorText>{error}</ErrorText>
      </YStack>
    </Sheet>
  );
}

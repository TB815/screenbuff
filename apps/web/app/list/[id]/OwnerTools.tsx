"use client";

import {
  deleteList,
  listErrorCopy,
  removeCollaborator,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, Heading, UserRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { DeleteListDialog } from "./DeleteListDialog";
import { InviteDialog } from "./InviteDialog";

/**
 * The owner's controls: who is on the list (with Remove), "Invite a friend" on a collaborative
 * list, and "Delete list".
 */
export function OwnerTools({
  listId,
  name,
  owner,
  collaborative,
  collaborators,
  pendingInvites,
}: {
  listId: number;
  name: string;
  owner: { id: string; username: string };
  collaborative: boolean;
  collaborators: Person[];
  pendingInvites: Person[];
}) {
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(person: Person) {
    if (!person.username) return;
    setBusy(person.id);
    setError(null);
    try {
      await removeCollaborator(createClient(), listId, person.username);
    } catch (e) {
      setError(listErrorCopy(e));
    } finally {
      setBusy(null);
      router.refresh();
    }
  }

  const people = [
    ...collaborators.map((p) => ({ person: p, invited: false })),
    ...pendingInvites.map((p) => ({ person: p, invited: true })),
  ];

  return (
    <YStack gap={16}>
      {collaborative ? (
        <YStack gap={8}>
          <Heading render="h2" fontSize={20}>
            Friends on this list
          </Heading>
          {people.length === 0 ? (
            <Body color="$textMuted">Invite friends so they can add titles too.</Body>
          ) : (
            people.map(({ person, invited }) => (
              <UserRow
                key={person.id}
                username={person.username ?? ""}
                displayName={person.display_name}
                avatarUrl={person.avatar_url}
                href={`/u/${encodeURIComponent(person.username ?? "")}`}
                trailing={
                  <>
                    {invited ? <Body color="$textMuted">Invited</Body> : null}
                    <Button
                      label={invited ? "Withdraw" : "Remove"}
                      accessibilityLabel={
                        invited
                          ? `Withdraw the invitation to @${person.username}`
                          : `Remove @${person.username}`
                      }
                      variant="secondary"
                      loading={busy === person.id}
                      disabled={busy !== null}
                      onPress={() => void remove(person)}
                    />
                  </>
                }
              />
            ))
          )}
        </YStack>
      ) : null}
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      <XStack gap={12} flexWrap="wrap">
        {collaborative ? (
          <Button label="Invite a friend" variant="secondary" onPress={() => setInviting(true)} />
        ) : null}
        <Button label="Delete list" variant="ghost" onPress={() => setDeleting(true)} />
      </XStack>
      {inviting ? (
        <InviteDialog
          listId={listId}
          ownerId={owner.id}
          memberIds={new Set(collaborators.map((p) => p.id))}
          invitedIds={new Set(pendingInvites.map((p) => p.id))}
          onClose={() => setInviting(false)}
        />
      ) : null}
      {deleting ? (
        <DeleteListDialog
          name={name}
          onClose={() => setDeleting(false)}
          onDelete={async () => {
            await deleteList(createClient(), listId);
            router.push(`/u/${encodeURIComponent(owner.username)}?tab=lists`);
          }}
        />
      ) : null}
    </YStack>
  );
}

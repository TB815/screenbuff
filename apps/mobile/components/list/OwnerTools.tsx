import {
  deleteList,
  listErrorCopy,
  removeCollaborator,
  type ListInput,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, Heading, UserRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { ErrorText } from "../ErrorText";
import { DeleteListSheet } from "./DeleteListSheet";
import { EditListSheet } from "./EditListSheet";
import { InviteSheet } from "./InviteSheet";

/**
 * The owner's controls: who is on the list (with Remove), "Invite a friend" on a collaborative
 * list, "Edit list" and "Delete list".
 */
export function OwnerTools({
  listId,
  settings,
  owner,
  collaborators,
  pendingInvites,
  onChanged,
  onEdited,
  onDeleted,
}: {
  listId: number;
  settings: ListInput;
  owner: { id: string; username: string };
  collaborators: Person[];
  pendingInvites: Person[];
  /** Loads the list again. */
  onChanged: () => void;
  /** The name, description or switches were saved. */
  onEdited: (input: ListInput) => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const { collaborative } = settings;
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(person: Person) {
    if (!person.username) return;
    setBusy(person.id);
    setError(null);
    try {
      await removeCollaborator(supabase(), listId, person.username);
    } catch (e) {
      setError(listErrorCopy(e));
    } finally {
      setBusy(null);
      onChanged();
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
          <Heading fontSize={20}>Friends on this list</Heading>
          {people.length === 0 ? (
            <Body color="$textMuted">Invite friends so they can add titles too.</Body>
          ) : (
            people.map(({ person, invited }) => (
              <UserRow
                key={person.id}
                username={person.username ?? ""}
                displayName={person.display_name}
                avatarUrl={person.avatar_url}
                href={`/u/${person.username}`}
                onPress={() => router.push(`/u/${person.username}`)}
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
      <ErrorText>{error}</ErrorText>
      <XStack gap={12} flexWrap="wrap">
        {collaborative ? (
          <Button label="Invite a friend" variant="secondary" onPress={() => setInviting(true)} />
        ) : null}
        <Button label="Edit list" variant="secondary" onPress={() => setEditing(true)} />
        <Button label="Delete list" variant="ghost" onPress={() => setDeleting(true)} />
      </XStack>
      {inviting ? (
        <InviteSheet
          listId={listId}
          owner={owner}
          members={collaborators}
          pending={pendingInvites}
          onInvited={onChanged}
          onClose={() => setInviting(false)}
        />
      ) : null}
      {editing ? (
        <EditListSheet
          listId={listId}
          initial={settings}
          onSaved={onEdited}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {deleting ? (
        <DeleteListSheet
          name={settings.name}
          onClose={() => setDeleting(false)}
          onDelete={async () => {
            await deleteList(supabase(), listId);
            setDeleting(false);
            onDeleted();
          }}
        />
      ) : null}
    </YStack>
  );
}

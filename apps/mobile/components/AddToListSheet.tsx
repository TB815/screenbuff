import {
  addToList,
  getListsContaining,
  listErrorCopy,
  removeFromList,
  type ListContaining,
} from "@screenbuff/db";
import { Body, Button, CheckboxRow, Sheet } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { ErrorText } from "./ErrorText";

/**
 * "Add to list" on a title: every list you can add to (yours, and ones you were invited to
 * edit) as a tick box. Ticking adds the title straight away; unticking takes it off.
 * "New list" makes a list with this title already in it.
 */
export function AddToListSheet({ titleId, onClose }: { titleId: number; onClose: () => void }) {
  const router = useRouter();
  const [lists, setLists] = useState<ListContaining[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    getListsContaining(supabase(), titleId)
      .then((found) => !stale && setLists(found))
      .catch(() => !stale && setLoadFailed(true));
    return () => {
      stale = true;
    };
  }, [titleId]);

  async function toggle(list: ListContaining, contains: boolean) {
    setBusy(list.listId);
    setError(null);
    try {
      if (contains) await addToList(supabase(), list.listId, titleId, null);
      else await removeFromList(supabase(), list.listId, titleId);
      setLists((current) =>
        (current ?? []).map((l) => (l.listId === list.listId ? { ...l, contains } : l)),
      );
    } catch (e) {
      setError(listErrorCopy(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet open title="Add to list" onClose={onClose}>
      <YStack gap={8} paddingTop={8}>
        {loadFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load your lists. Try again in a minute.
          </Body>
        ) : lists === null ? (
          <Body color="$textMuted">Loading your lists…</Body>
        ) : lists.length === 0 ? (
          <Body color="$textMuted">You don&apos;t have any lists yet.</Body>
        ) : (
          lists.map((l) => (
            <CheckboxRow
              key={l.listId}
              label={l.name}
              checked={l.contains}
              disabled={busy !== null}
              onChange={(next) => void toggle(l, next)}
            />
          ))
        )}
        <ErrorText>{error}</ErrorText>
        <Button
          label="New list"
          variant="ghost"
          onPress={() => {
            onClose();
            router.push(`/lists/new?add=${titleId}`);
          }}
        />
      </YStack>
    </Sheet>
  );
}

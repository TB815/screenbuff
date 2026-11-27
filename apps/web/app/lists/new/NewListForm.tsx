"use client";

import { track } from "@screenbuff/analytics";
import { addToList, createList, LIST_NAME_MAX, validateListName } from "@screenbuff/db";
import { Body, Button, Heading, Switch, TextArea, TextField } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { listPath } from "../../../lib/listPath";

/** /lists/new: name, description, "Ranked" and "Friends can add to this list", then Create. */
export function NewListForm({ addTitleId }: { addTitleId: number | null }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ranked, setRanked] = useState(false);
  const [collaborative, setCollaborative] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function create() {
    const check = validateListName(name);
    if (!check.ok) {
      setNameError(
        check.reason === "empty"
          ? "Give your list a name."
          : `Keep the name to ${LIST_NAME_MAX} characters.`,
      );
      return;
    }
    setNameError(undefined);
    setFailed(false);
    setBusy(true);
    try {
      const client = createClient();
      const id = await createList(client, {
        name: check.value,
        description: description.trim() || null,
        ranked,
        collaborative,
      });
      track("list_created", { ranked, collaborative });
      // The list exists now; if adding the title fails, it can be added from the list page.
      if (addTitleId !== null) await addToList(client, id, addTitleId, null).catch(() => {});
      router.push(listPath(id, check.value));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={560}>
        <Heading render="h1" fontSize={36}>
          New list
        </Heading>
        <TextField label="Name" value={name} onChangeText={setName} error={nameError} />
        <YStack gap={6}>
          <Body color="$textSoft" fontSize={14} fontWeight="500">
            Description (optional)
          </Body>
          <TextArea label="Description" value={description} onChange={setDescription} rows={3} />
        </YStack>
        <YStack>
          <Switch label="Ranked" checked={ranked} onChange={setRanked} />
          <Switch
            label="Friends can add to this list"
            checked={collaborative}
            onChange={setCollaborative}
          />
        </YStack>
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t make your list. Try again.
          </Body>
        ) : null}
        <YStack alignSelf="flex-start">
          <Button label="Create" loading={busy} onPress={() => void create()} />
        </YStack>
      </YStack>
    </Content>
  );
}

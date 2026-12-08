"use client";

import { updateList, type ListInput } from "@screenbuff/db";
import { Sheet } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { listPath } from "../../../lib/listPath";
import { createClient } from "../../../lib/supabase/browser";
import { ListForm } from "../../components/ListForm";

/** The owner's "Edit list": the New list form, filled in. Renaming moves to the new address. */
export function EditListDialog({
  listId,
  initial,
  onClose,
}: {
  listId: number;
  initial: ListInput;
  onClose: () => void;
}) {
  const router = useRouter();

  async function save(input: ListInput) {
    await updateList(createClient(), listId, input);
    onClose();
    const path = listPath(listId, input.name);
    if (path !== listPath(listId, initial.name)) router.replace(path);
    router.refresh();
  }

  return (
    <Sheet open title="Edit list" onClose={onClose}>
      <YStack paddingTop={8}>
        <ListForm
          initial={initial}
          submitLabel="Save"
          failedCopy="We couldn't save your list. Try again."
          onSubmit={save}
        />
      </YStack>
    </Sheet>
  );
}

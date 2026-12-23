import { updateList, type ListInput } from "@screenbuff/db";
import { Sheet } from "@screenbuff/ui";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { ListForm } from "../ListForm";

/** The owner's "Edit list": the New list form, filled in. */
export function EditListSheet({
  listId,
  initial,
  onSaved,
  onClose,
}: {
  listId: number;
  initial: ListInput;
  /** Shows what was saved and loads the list again. */
  onSaved: (input: ListInput) => void;
  onClose: () => void;
}) {
  async function save(input: ListInput) {
    await updateList(supabase(), listId, input);
    onClose();
    onSaved(input);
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

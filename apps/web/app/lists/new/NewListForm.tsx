"use client";

import { track } from "@screenbuff/analytics";
import { addToList, createList, type ListInput } from "@screenbuff/db";
import { Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { listPath } from "../../../lib/listPath";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { ListForm } from "../../components/ListForm";

const BLANK: ListInput = { name: "", description: null, ranked: false, collaborative: false };

/** /lists/new: name, description, "Ranked" and "Friends can add to this list", then Create. */
export function NewListForm({ addTitleId }: { addTitleId: number | null }) {
  const router = useRouter();

  async function create(input: ListInput) {
    const client = createClient();
    const id = await createList(client, input);
    track("list_created", { ranked: input.ranked, collaborative: input.collaborative });
    // The list exists now; if adding the title fails, it can be added from the list page.
    if (addTitleId !== null) await addToList(client, id, addTitleId, null).catch(() => {});
    router.push(listPath(id, input.name));
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={560}>
        <Heading render="h1" fontSize={36}>
          New list
        </Heading>
        <ListForm
          initial={BLANK}
          submitLabel="Create"
          failedCopy="We couldn't make your list. Try again."
          onSubmit={create}
        />
      </YStack>
    </Content>
  );
}

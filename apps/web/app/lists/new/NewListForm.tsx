"use client";

import { track } from "@screenbuff/analytics";
import { BLANK_LIST, createListWithTitle, listPath, type ListInput } from "@screenbuff/db";
import { Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { ListForm } from "../../components/ListForm";

/** /lists/new: name, description, "Ranked" and "Friends can add to this list", then Create. */
export function NewListForm({ addTitleId }: { addTitleId: number | null }) {
  const router = useRouter();

  async function create(input: ListInput) {
    const id = await createListWithTitle(createClient(), input, addTitleId);
    track("list_created", { ranked: input.ranked, collaborative: input.collaborative });
    router.push(listPath(id, input.name));
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={560}>
        <Heading render="h1" fontSize={36}>
          New list
        </Heading>
        <ListForm
          initial={BLANK_LIST}
          submitLabel="Create"
          failedCopy="We couldn't make your list. Try again."
          onSubmit={create}
        />
      </YStack>
    </Content>
  );
}

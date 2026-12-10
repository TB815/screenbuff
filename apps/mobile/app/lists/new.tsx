import { track } from "@screenbuff/analytics";
import {
  BLANK_LIST,
  createListWithTitle,
  listPath,
  titleIdFromParam,
  type ListInput,
} from "@screenbuff/db";
import { Heading } from "@screenbuff/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ListForm } from "../../components/ListForm";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";

/** New list. ?add={titleId} (from a title's "Add to list") puts that title in it. */
export default function NewList() {
  const router = useRouter();
  const { add } = useLocalSearchParams<{ add?: string }>();

  async function create(input: ListInput) {
    const id = await createListWithTitle(supabase(), input, titleIdFromParam(add));
    track("list_created", { ranked: input.ranked, collaborative: input.collaborative });
    // In place of the form, so Back doesn't return to it.
    router.replace(listPath(id, input.name));
  }

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>New list</Heading>
      <ListForm
        initial={BLANK_LIST}
        submitLabel="Create"
        failedCopy="We couldn't make your list. Try again."
        onSubmit={create}
      />
    </Scroller>
  );
}

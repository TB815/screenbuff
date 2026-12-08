import { Button } from "@screenbuff/ui";
import type { usePaged } from "../lib/usePaged";
import { ErrorText } from "./ErrorText";

/** "Show more" under a list from usePaged, while there is more. */
export function ShowMore({
  list,
}: {
  list: Pick<ReturnType<typeof usePaged>, "hasMore" | "loading" | "failed" | "showMore">;
}) {
  return (
    <>
      <ErrorText>{list.failed ? "We couldn't load more. Try again." : null}</ErrorText>
      {list.hasMore ? (
        <Button
          label="Show more"
          variant="secondary"
          loading={list.loading}
          onPress={list.showMore}
        />
      ) : null}
    </>
  );
}

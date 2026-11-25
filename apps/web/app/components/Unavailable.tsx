"use client";

import { Button, EmptyState } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { Content } from "./Content";

/** Shown when TMDB can't be reached for a title or person we don't have yet. */
export function Unavailable() {
  const router = useRouter();
  return (
    <Content>
      <div role="alert">
        <EmptyState
          glyph="!"
          title="We couldn't load this right now. Try again in a minute."
          action={<Button label="Try again" variant="secondary" onPress={() => router.refresh()} />}
        />
      </div>
    </Content>
  );
}

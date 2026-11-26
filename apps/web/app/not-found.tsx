"use client";

import { Button, EmptyState } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { Content } from "./components/Content";

// Any page that doesn't exist, and titles or people TMDB doesn't know (notFound()).
export default function NotFound() {
  const router = useRouter();
  return (
    <Content>
      <EmptyState
        title="We couldn't find that one."
        action={
          <Button
            label="Search instead"
            variant="secondary"
            onPress={() => router.push("/search")}
          />
        }
      >
        The link may be wrong, or it was removed.
      </EmptyState>
    </Content>
  );
}

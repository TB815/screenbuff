import { Button, EmptyState, Skeleton } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { YStack } from "tamagui";

/** A title or person that doesn't exist (the web's "not found" page, in the same words). */
export function NotFound() {
  const router = useRouter();
  return (
    <EmptyState
      title="We couldn't find that one."
      action={
        <Button label="Search instead" variant="secondary" onPress={() => router.push("/search")} />
      }
    >
      The link may be wrong, or it was removed.
    </EmptyState>
  );
}

/** We couldn't load it (no connection, or TMDB is down for something we don't have yet). */
export function Unavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <YStack role="alert">
      <EmptyState
        glyph="!"
        title="We couldn't load this right now. Try again in a minute."
        action={<Button label="Try again" variant="secondary" onPress={onRetry} />}
      />
    </YStack>
  );
}

/** Grey placeholders while a screen loads. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <YStack gap={12} aria-busy role="status" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} width="100%" height={64} />
      ))}
    </YStack>
  );
}

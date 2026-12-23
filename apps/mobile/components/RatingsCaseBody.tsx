import { track } from "@screenbuff/analytics";
import {
  CheckChangedError,
  COUNT_RATINGS_LABEL,
  decideRatings,
  KEEP_RATINGS_OUT_LABEL,
  RATINGS_GONE_COPY,
  ratingsCaseLines,
  ratingsWindowLine,
  REASON_LABELS,
  STAFF_FAILED,
  type RatingsCase,
} from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { ErrorText } from "./ErrorText";

/** A title with unusual ratings: the numbers, and whether they count toward its score. */
export function RatingsCaseBody({ data }: { data: RatingsCase }) {
  const router = useRouter();
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(count: boolean) {
    setBusy(true);
    setError(null);
    try {
      await decideRatings(supabase(), data.id, count);
    } catch (e) {
      const gone = e instanceof CheckChangedError;
      setClosed(gone);
      setError(gone ? RATINGS_GONE_COPY : STAFF_FAILED);
      setBusy(false);
      return;
    }
    track("mod_action", { action: count ? "count_ratings" : "keep_out_ratings" });
    router.replace("/admin");
  }

  return (
    <YStack gap={24}>
      <Heading fontSize={26}>{`${REASON_LABELS.unusual_ratings}: ${data.title}`}</Heading>
      <YStack gap={8} role="group" aria-label="What happened">
        <Body color="$textMuted">{ratingsWindowLine(data)}</Body>
        {ratingsCaseLines(data).map((line) => (
          <Body key={line}>{line}</Body>
        ))}
      </YStack>
      <ErrorText>{error}</ErrorText>
      {closed ? null : (
        <YStack gap={8}>
          <Button
            label={COUNT_RATINGS_LABEL}
            variant="secondary"
            disabled={busy}
            onPress={() => void decide(true)}
          />
          <Button
            label={KEEP_RATINGS_OUT_LABEL}
            variant="secondary"
            disabled={busy}
            onPress={() => void decide(false)}
          />
        </YStack>
      )}
    </YStack>
  );
}

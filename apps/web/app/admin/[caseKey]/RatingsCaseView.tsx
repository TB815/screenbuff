"use client";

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
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

/** A title with unusual ratings: the numbers, and whether they count toward its score. */
export function RatingsCaseView({ data }: { data: RatingsCase }) {
  const router = useRouter();
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Blank until the page is live in the browser, whose time zone the server doesn't know.
  const [when, setWhen] = useState("");
  useEffect(() => setWhen(ratingsWindowLine(data)), [data]);

  async function decide(count: boolean) {
    setBusy(true);
    setError(null);
    try {
      await decideRatings(createClient(), data.id, count);
    } catch (e) {
      const gone = e instanceof CheckChangedError;
      setClosed(gone);
      setError(gone ? RATINGS_GONE_COPY : STAFF_FAILED);
      setBusy(false);
      return;
    }
    track("mod_action", { action: count ? "count_ratings" : "keep_out_ratings" });
    router.push("/admin");
    router.refresh();
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <YStack gap={6}>
          <TextLink href="/admin" color="$textMuted">
            Moderation
          </TextLink>
          <Heading render="h1" fontSize={28}>
            {`${REASON_LABELS.unusual_ratings}: ${data.title}`}
          </Heading>
        </YStack>
        <YStack gap={8} role="group" aria-label="What happened">
          <Body color="$textMuted">{when}</Body>
          {ratingsCaseLines(data).map((line) => (
            <Body key={line}>{line}</Body>
          ))}
        </YStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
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
    </Content>
  );
}

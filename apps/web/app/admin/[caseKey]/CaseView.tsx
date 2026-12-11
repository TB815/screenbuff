"use client";

import { track } from "@screenbuff/analytics";
import { act, dismiss, type ModCase } from "@screenbuff/db";
import { Body, Heading, ModActionBar, type ModDecision } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { RelativeTime } from "../../components/RelativeTime";
import { TextLink } from "../../components/TextLink";
import { REASON_LABELS, STAFF_FAILED } from "../AdminView";

// The same weights as the queue (decision 7), to name the most serious reason in the notice.
const WEIGHT: Record<string, number> = {
  illegal: 100,
  self_harm: 90,
  sexual: 60,
  harassment: 60,
  spam: 30,
  spoiler: 20,
  other: 10,
};

const asText = (v: unknown) => (typeof v === "string" && v ? v : null);

/** The words of a case's content, whatever its kind. */
function lines(kind: string, c: Record<string, unknown> | null): string[] {
  if (!c) return [];
  const pick =
    kind === "review"
      ? [c.title_name ? `Review of ${String(c.title_name)}` : null, c.review]
      : kind === "comment"
        ? [c.body]
        : kind === "list"
          ? [c.name, c.description]
          : [c.display_name, c.username ? `@${String(c.username)}` : null, c.bio];
  return pick.map(asText).filter((v): v is string => v !== null);
}

function Block({ title, text }: { title: string; text: string[] }) {
  return (
    <YStack gap={4} role="group" aria-label={title}>
      <Body color="$textMuted" fontWeight="600">
        {title}
      </Body>
      {text.length === 0 ? (
        <Body color="$textMuted">Nothing (it&apos;s gone or empty).</Body>
      ) : (
        text.map((t, i) => <Body key={i}>{t}</Body>)
      )}
    </YStack>
  );
}

export function CaseView({ caseKey, data }: { caseKey: string; data: ModCase }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { target, author } = data;
  const username = author.username ?? "unknown";

  async function finish(job: () => Promise<void>, action: string) {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch {
      setError(STAFF_FAILED);
      setBusy(false);
      return;
    }
    track("mod_action", { action });
    router.push("/admin");
    router.refresh();
  }

  const decide = ({ remove, strike }: ModDecision) =>
    finish(
      () =>
        act(createClient(), caseKey, {
          remove,
          strike,
          reason:
            [...data.reports].sort((a, b) => (WEIGHT[b.reason] ?? 0) - (WEIGHT[a.reason] ?? 0))[0]
              ?.reason ?? "other",
        }),
      strike ?? "remove",
    );

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <YStack gap={6}>
          <TextLink href="/admin" color="$textMuted">
            Moderation
          </TextLink>
          <Heading render="h1" fontSize={28}>
            {`Reported ${target.kind} by @${username}`}
          </Heading>
        </YStack>
        <Block title="As reported" text={lines(target.kind, data.snapshot)} />
        <Block title="As it is now" text={lines(target.kind, data.currentContent)} />
        <YStack gap={8} role="group" aria-label="Reports">
          <Body color="$textMuted" fontWeight="600">
            {data.reports.length === 1 ? "1 report" : `${data.reports.length} reports`}
          </Body>
          {data.reports.map((r, i) => (
            <YStack key={i} gap={2}>
              <Body>
                {`${REASON_LABELS[r.reason] ?? r.reason}, from @${r.reporterUsername ?? "someone who left"} `}
                <RelativeTime iso={r.createdAt} />
              </Body>
              {r.note ? <Body color="$textSoft">{r.note}</Body> : null}
            </YStack>
          ))}
        </YStack>
        <YStack gap={2} role="group" aria-label="Author">
          <Body color="$textMuted" fontWeight="600">
            {`@${username}`}
          </Body>
          <Body color="$textSoft">
            {`Joined `}
            <RelativeTime iso={author.joinedAt} />
            {`. ${author.strikes12Months} strike${author.strikes12Months === 1 ? "" : "s"} in the last 12 months. Standing: ${author.standing}. ${author.otherOpenCases} open case${author.otherOpenCases === 1 ? "" : "s"}.`}
          </Body>
        </YStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        <ModActionBar
          // A fresh bar for each case, so "Also remove it" starts unticked.
          key={caseKey}
          username={username}
          suggested={data.suggestedAction}
          busy={busy}
          onAction={(d) => void decide(d)}
          onDismiss={() => void finish(() => dismiss(createClient(), caseKey), "dismiss")}
        />
      </YStack>
    </Content>
  );
}

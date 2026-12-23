"use client";

import { track } from "@screenbuff/analytics";
import {
  act,
  AUTOMATIC_CHECK_LABEL,
  caseAfterRefusal,
  caseContentLines,
  caseHeading,
  claudeNoteLine,
  CheckChangedError,
  decideCheck,
  dismiss,
  hiddenByCheckLines,
  isCheckCase,
  mostSeriousReason,
  checkReasonLabel,
  REASON_LABELS,
  STAFF_FAILED,
  type ModCase,
} from "@screenbuff/db";
import { Body, Heading, ModActionBar, type ModDecision } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { RelativeTime } from "../../components/RelativeTime";
import { TextLink } from "../../components/TextLink";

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

export function CaseView({ caseKey, initial }: { caseKey: string; initial: ModCase }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { target, author } = data;
  const username = author.username ?? "unknown";
  const claudeNote = claudeNoteLine(data.claudeNote);
  // An automatic check, which is decided for exactly the words shown here.
  const check = isCheckCase(data) ? data.check : null;

  async function finish(job: () => Promise<void>, action: string) {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      if (check && e instanceof CheckChangedError) {
        const now = await caseAfterRefusal(createClient(), caseKey, check);
        if (now.latest) setData(now.latest);
        setClosed(now.gone);
        setError(now.message);
      } else setError(STAFF_FAILED);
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
        check
          ? decideCheck(createClient(), check, { approve: false, strike })
          : act(createClient(), caseKey, {
              remove,
              strike,
              reason: mostSeriousReason(data.reports.map((r) => r.reason)),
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
            {caseHeading(data)}
          </Heading>
        </YStack>
        {check ? null : (
          <Block title="As reported" text={caseContentLines(target.kind, data.snapshot)} />
        )}
        <Block
          title={check ? "What they wrote" : "As it is now"}
          text={caseContentLines(target.kind, data.currentContent)}
        />
        {check ? (
          <Body color="$textSoft">
            {check.status === "rejected"
              ? "You can add a strike, or undo it from Recent actions."
              : `Why it's here: ${checkReasonLabel(check.reason)}`}
          </Body>
        ) : null}
        {hiddenByCheckLines(data).map((line) => (
          <Body key={line} color="$warning">
            {line}
          </Body>
        ))}
        {claudeNote ? <Block title={AUTOMATIC_CHECK_LABEL} text={[claudeNote]} /> : null}
        {check && data.reports.length === 0 ? null : (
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
        )}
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
        {closed ? null : (
          <ModActionBar
            kind={check ? (check.status === "rejected" ? "removed" : "check") : "report"}
            // A fresh bar for each case, so "Also remove it" starts unticked.
            key={caseKey}
            username={username}
            // The check wasn't sure, so it suggests nothing (least of all for someone who may be at risk).
            suggested={check?.status === "needs_staff" ? null : data.suggestedAction}
            busy={busy}
            onAction={(d) => void decide(d)}
            onDismiss={() =>
              void finish(
                () =>
                  check
                    ? decideCheck(createClient(), check, { approve: true })
                    : dismiss(createClient(), caseKey),
                "dismiss",
              )
            }
          />
        )}
      </YStack>
    </Content>
  );
}

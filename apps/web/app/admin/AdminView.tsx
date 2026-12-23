"use client";

import { track } from "@screenbuff/analytics";
import {
  AUTOMATIC_CHECK_LABEL,
  caseKindLabel,
  checkReasonLabel,
  CHECKS_DELAYED_COPY,
  checksUsageLine,
  type ChecksStatus,
  claudeNoteLine,
  MOD_ACTION_LABELS,
  REASON_LABELS,
  STAFF_FAILED,
  undo,
  type QueueCase,
  type RecentAction,
} from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, ModCaseCard, Tabs } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { Content } from "../components/Content";
import { RelativeTime } from "../components/RelativeTime";
import { TextLink } from "../components/TextLink";
import { RecsPanel } from "./RecsPanel";

const TABS = ["Queue", "Recent actions", "Recommendations"];

export function AdminView({
  queue,
  recent,
  counts,
  checks,
}: {
  queue: QueueCase[];
  recent: RecentAction[];
  /** Null when they couldn't be loaded: the lines are left out. */
  counts: { supporters: number; ideasUnderReview: number } | null;
  /** How the automatic checks are doing. Null when there are none yet, or it couldn't be loaded. */
  checks: ChecksStatus | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState(TABS[0]!);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function undoAction(id: number) {
    setBusy(id);
    setError(null);
    try {
      await undo(createClient(), id);
      track("mod_action", { action: "undo" });
      router.refresh();
    } catch {
      setError(STAFF_FAILED);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <Heading render="h1" fontSize={32}>
          Moderation
        </Heading>
        {counts ? (
          <YStack gap={4}>
            <Body color="$textSoft">{`Supporters: ${counts.supporters}`}</Body>
            <Body color="$textSoft">{`Ideas under review: ${counts.ideasUnderReview}`}</Body>
          </YStack>
        ) : null}
        {checks ? (
          <YStack gap={4}>
            <Body color="$textSoft">{checksUsageLine(checks)}</Body>
            {checks.delayed ? (
              <Body role="status" color="$warning">
                {CHECKS_DELAYED_COPY}
              </Body>
            ) : null}
          </YStack>
        ) : null}
        <Tabs items={TABS} value={tab} onChange={setTab} />
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {tab === "Queue" ? (
          <section aria-label="Open cases">
            <YStack gap={12}>
              {queue.length === 0 ? (
                <EmptyState title="Nothing to review">
                  Nothing is waiting for you right now.
                </EmptyState>
              ) : null}
              {queue.map((c) => (
                <ModCaseCard
                  key={c.key}
                  preview={c.preview || `(a ${caseKindLabel(c.kind)} with no text)`}
                  topReason={REASON_LABELS[c.topReason] ?? c.topReason}
                  reportCount={c.reportCount}
                  source={c.automatic ? AUTOMATIC_CHECK_LABEL : undefined}
                  note={claudeNoteLine(c.claudeNote)}
                  username={c.authorUsername ?? "unknown"}
                  onPress={() => router.push(`/admin/${encodeURIComponent(c.key)}`)}
                />
              ))}
            </YStack>
          </section>
        ) : tab === "Recommendations" ? (
          <RecsPanel />
        ) : (
          <YStack role="list" aria-label="Recent actions" gap={8}>
            {recent.length === 0 ? <Body color="$textMuted">Nothing yet.</Body> : null}
            {recent.map((a) => {
              const label = MOD_ACTION_LABELS[a.action] ?? a.action;
              const canUndo = a.action !== "undo" && a.action !== "dismiss" && !a.undoneAt;
              return (
                <XStack
                  key={a.id}
                  role="listitem"
                  alignItems="center"
                  gap={12}
                  paddingVertical={8}
                  borderBottomWidth={1}
                  borderBottomColor="$border"
                >
                  <YStack flex={1} minWidth={0}>
                    <Body fontWeight="600">
                      {`${label} @${a.username ?? "unknown"}${a.targetKind ? ` (${caseKindLabel(a.targetKind)})` : ""}`}
                    </Body>
                    {a.preview ? (
                      <Body color="$textSoft" numberOfLines={3}>
                        {a.preview}
                      </Body>
                    ) : null}
                    <Body color="$textMuted" fontSize={13}>
                      {a.automatic ? `${AUTOMATIC_CHECK_LABEL} · ` : ""}
                      {a.reason ? `${checkReasonLabel(a.reason)} · ` : ""}
                      <RelativeTime iso={a.createdAt} />
                    </Body>
                    {a.checkId !== null ? (
                      <TextLink href={`/admin/${encodeURIComponent(`check:${a.checkId}`)}`}>
                        Open to add a strike
                      </TextLink>
                    ) : null}
                  </YStack>
                  {a.undoneAt ? (
                    <Body color="$textMuted">Undone</Body>
                  ) : canUndo ? (
                    <Button
                      label={`Undo ${label.toLowerCase()} for @${a.username ?? "unknown"}`}
                      variant="secondary"
                      loading={busy === a.id}
                      onPress={() => void undoAction(a.id)}
                    />
                  ) : null}
                </XStack>
              );
            })}
          </YStack>
        )}
      </YStack>
    </Content>
  );
}

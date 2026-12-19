"use client";

import { track } from "@screenbuff/analytics";
import {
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
import { RecsPanel } from "./RecsPanel";

const TABS = ["Queue", "Recent actions", "Recommendations"];

export function AdminView({
  queue,
  recent,
  counts,
}: {
  queue: QueueCase[];
  recent: RecentAction[];
  /** Null when they couldn't be loaded: the lines are left out. */
  counts: { supporters: number; ideasUnderReview: number } | null;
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
                <EmptyState title="Nothing to review">No open reports right now.</EmptyState>
              ) : null}
              {queue.map((c) => (
                <ModCaseCard
                  key={c.key}
                  preview={c.preview || `(a ${c.kind} with no text)`}
                  topReason={REASON_LABELS[c.topReason] ?? c.topReason}
                  reportCount={c.reportCount}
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
                      {`${label} @${a.username ?? "unknown"}${a.targetKind ? ` (${a.targetKind})` : ""}`}
                    </Body>
                    <Body color="$textMuted" fontSize={13}>
                      {a.reason ? `${a.reason} · ` : ""}
                      <RelativeTime iso={a.createdAt} />
                    </Body>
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

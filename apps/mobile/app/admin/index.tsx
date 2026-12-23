import { track } from "@screenbuff/analytics";
import {
  AUTOMATIC_CHECK_LABEL,
  caseKindLabel,
  claudeNoteLine,
  checkReasonLabel,
  CHECKS_DELAYED_COPY,
  checksUsageLine,
  getChecksStatus,
  getQueue,
  getRecent,
  getRecsStats,
  getSupporterCounts,
  isStaff,
  MOD_ACTION_LABELS,
  REASON_LABELS,
  STAFF_FAILED,
  timeAgo,
  undo,
  winRateText,
  type ChecksStatus,
  type Loaded,
  type QueueCase,
  type RecentAction,
  type RecsStats,
} from "@screenbuff/db";
import {
  Body,
  Button,
  EmptyState,
  Heading,
  ModCaseCard,
  RecsStatsPanel,
  Tabs,
} from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

type AdminData = {
  staff: boolean;
  queue: QueueCase[];
  recent: RecentAction[];
  /** Null when they couldn't be loaded: the lines are left out. */
  counts: { supporters: number; ideasUnderReview: number } | null;
  /** How the automatic checks are doing. Null when there are none yet, or it couldn't be loaded. */
  checks: ChecksStatus | null;
};

async function loadAdmin(): Promise<Loaded<AdminData>> {
  const client = supabase();
  // Failing to find out isn't "no": that shows "Try again" instead of sending staff away.
  if (!(await isStaff(client))) {
    return {
      status: "ok",
      data: { staff: false, queue: [], recent: [], counts: null, checks: null },
    };
  }
  const [queue, recent, counts, checks] = await Promise.all([
    getQueue(client),
    getRecent(client),
    // Two lines of totals aren't worth losing the queue over.
    getSupporterCounts(client).catch(() => null),
    getChecksStatus(client).catch(() => null),
  ]);
  return { status: "ok", data: { staff: true, queue, recent, counts, checks } };
}

const TABS = ["Queue", "Recent actions", "Recommendations"];

/** The moderation queue and Recent actions. Staff only: anyone else is sent back. */
export default function Admin() {
  const { loaded, reload, retry } = useLoaded(loadAdmin);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Moderation</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? (
        loaded.data.staff ? (
          <AdminBody data={loaded.data} onChanged={() => void reload()} />
        ) : (
          <NotStaff />
        )
      ) : null}
    </Scroller>
  );
}

/** Not staff (opened by a link): go back, like the web's not-found page. */
function NotStaff() {
  const router = useRouter();
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/home");
  }, [router]);
  return null;
}

function AdminBody({ data, onChanged }: { data: AdminData; onChanged: () => void }) {
  const router = useRouter();
  const [tab, setTab] = useState(TABS[0]!);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function undoAction(id: number) {
    setBusy(id);
    setError(null);
    try {
      await undo(supabase(), id);
      track("mod_action", { action: "undo" });
      onChanged();
    } catch {
      setError(STAFF_FAILED);
    } finally {
      setBusy(null);
    }
  }

  return (
    <YStack gap={16}>
      {data.counts ? (
        <YStack gap={4}>
          <Body color="$textSoft">{`Supporters: ${data.counts.supporters}`}</Body>
          <Body color="$textSoft">{`Ideas under review: ${data.counts.ideasUnderReview}`}</Body>
        </YStack>
      ) : null}
      {data.checks ? (
        <YStack gap={4}>
          <Body color="$textSoft">{checksUsageLine(data.checks)}</Body>
          {data.checks.delayed ? (
            <Body role="status" color="$warning">
              {CHECKS_DELAYED_COPY}
            </Body>
          ) : null}
        </YStack>
      ) : null}
      <Tabs items={TABS} value={tab} onChange={setTab} />
      <ErrorText>{error}</ErrorText>
      {tab === "Queue" ? (
        <YStack gap={12} role="region" aria-label="Open cases">
          {data.queue.length === 0 ? (
            <EmptyState title="Nothing to review">Nothing is waiting for you right now.</EmptyState>
          ) : null}
          {data.queue.map((c) => (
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
      ) : tab === "Recommendations" ? (
        <RecsPanel />
      ) : (
        <YStack role="list" aria-label="Recent actions" gap={8}>
          {data.recent.length === 0 ? <Body color="$textMuted">Nothing yet.</Body> : null}
          {data.recent.map((a) => {
            const label = MOD_ACTION_LABELS[a.action] ?? a.action;
            const canUndo = a.action !== "undo" && a.action !== "dismiss" && !a.undoneAt;
            return (
              <YStack
                key={a.id}
                role="listitem"
                gap={6}
                paddingVertical={8}
                borderBottomWidth={1}
                borderBottomColor="$border"
              >
                <Body fontWeight="600">
                  {`${label} @${a.username ?? "unknown"}${a.targetKind ? ` (${caseKindLabel(a.targetKind)})` : ""}`}
                </Body>
                {a.preview ? (
                  <Body color="$textSoft" numberOfLines={3}>
                    {a.preview}
                  </Body>
                ) : null}
                <Body color="$textMuted" fontSize={13}>
                  {[
                    a.automatic ? AUTOMATIC_CHECK_LABEL : null,
                    a.reason ? checkReasonLabel(a.reason) : null,
                    timeAgo(a.createdAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Body>
                {a.checkId !== null ? (
                  <XStack>
                    <Button
                      label="Open to add a strike"
                      variant="ghost"
                      onPress={() =>
                        router.push(`/admin/${encodeURIComponent(`check:${a.checkId}`)}`)
                      }
                    />
                  </XStack>
                ) : null}
                {a.undoneAt ? (
                  <Body color="$textMuted">Undone</Body>
                ) : canUndo ? (
                  <XStack>
                    <Button
                      label="Undo"
                      accessibilityLabel={`Undo ${label.toLowerCase()} for @${a.username ?? "unknown"}`}
                      variant="secondary"
                      loading={busy === a.id}
                      onPress={() => void undoAction(a.id)}
                    />
                  </XStack>
                ) : null}
              </YStack>
            );
          })}
        </YStack>
      )}
    </YStack>
  );
}

/** How the safe and bold picks are doing. Loads only when the tab opens. */
function RecsPanel() {
  const [stats, setStats] = useState<RecsStats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    getRecsStats(supabase()).then(
      (loaded) => {
        if (!stale) setStats(loaded);
      },
      () => {
        if (!stale) setFailed(true);
      },
    );
    return () => {
      stale = true;
    };
  }, []);

  if (failed) return <ErrorText>We couldn&apos;t load this right now.</ErrorText>;
  if (!stats) return <Loading />;
  return (
    <YStack role="region" aria-label="Recommendations">
      <RecsStatsPanel stats={stats} winRate={winRateText} />
    </YStack>
  );
}

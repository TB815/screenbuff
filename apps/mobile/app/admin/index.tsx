import { track } from "@screenbuff/analytics";
import {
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
};

async function loadAdmin(): Promise<Loaded<AdminData>> {
  const client = supabase();
  if (!(await isStaff(client).catch(() => false))) {
    return { status: "ok", data: { staff: false, queue: [], recent: [], counts: null } };
  }
  const [queue, recent, counts] = await Promise.all([
    getQueue(client),
    getRecent(client),
    // Two lines of totals aren't worth losing the queue over.
    getSupporterCounts(client).catch(() => null),
  ]);
  return { status: "ok", data: { staff: true, queue, recent, counts } };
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
      <Tabs items={TABS} value={tab} onChange={setTab} />
      <ErrorText>{error}</ErrorText>
      {tab === "Queue" ? (
        <YStack gap={12} role="region" aria-label="Open cases">
          {data.queue.length === 0 ? (
            <EmptyState title="Nothing to review">No open reports right now.</EmptyState>
          ) : null}
          {data.queue.map((c) => (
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
                  {`${label} @${a.username ?? "unknown"}${a.targetKind ? ` (${a.targetKind})` : ""}`}
                </Body>
                <Body color="$textMuted" fontSize={13}>
                  {`${a.reason ? `${a.reason} · ` : ""}${timeAgo(a.createdAt)}`}
                </Body>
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

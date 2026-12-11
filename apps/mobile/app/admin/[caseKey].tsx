import { track } from "@screenbuff/analytics";
import {
  act,
  caseContentLines,
  dismiss,
  getCase,
  isStaff,
  mostSeriousReason,
  REASON_LABELS,
  STAFF_FAILED,
  timeAgo,
  type Loaded,
  type ModCase,
} from "@screenbuff/db";
import { Body, Heading, ModActionBar, type ModDecision } from "@screenbuff/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, NotFound, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

type CaseData = { staff: boolean; data: ModCase | null };

function decode(param: string | string[] | undefined): string {
  const raw = typeof param === "string" ? param : "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

async function loadCase(key: string): Promise<Loaded<CaseData>> {
  const client = supabase();
  if (!(await isStaff(client).catch(() => false))) {
    return { status: "ok", data: { staff: false, data: null } };
  }
  // A case someone else already closed is gone from the queue.
  const data = await getCase(client, key).catch(() => null);
  return data ? { status: "ok", data: { staff: true, data } } : { status: "not_found" };
}

/** One reported thing, with the actions. Staff only: anyone else is sent back. */
export default function CaseScreen() {
  const router = useRouter();
  const key = decode(useLocalSearchParams<{ caseKey: string }>().caseKey);
  const { loaded, retry } = useLoaded(useCallback(() => loadCase(key), [key]));
  const notStaff = loaded?.status === "ok" && !loaded.data.staff;
  useEffect(() => {
    if (!notStaff) return;
    if (router.canGoBack()) router.back();
    else router.replace("/home");
  }, [notStaff, router]);
  if (notStaff) return null;
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" && loaded.data.data ? (
        <CaseBody caseKey={key} data={loaded.data.data} />
      ) : null}
    </Scroller>
  );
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

function CaseBody({ caseKey, data }: { caseKey: string; data: ModCase }) {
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
    router.replace("/admin");
  }

  const decide = ({ remove, strike }: ModDecision) =>
    finish(
      () =>
        act(supabase(), caseKey, {
          remove,
          strike,
          reason: mostSeriousReason(data.reports.map((r) => r.reason)),
        }),
      strike ?? "remove",
    );

  return (
    <YStack gap={24}>
      <Heading fontSize={26}>{`Reported ${target.kind} by @${username}`}</Heading>
      <Block title="As reported" text={caseContentLines(target.kind, data.snapshot)} />
      <Block title="As it is now" text={caseContentLines(target.kind, data.currentContent)} />
      <YStack gap={8} role="group" aria-label="Reports">
        <Body color="$textMuted" fontWeight="600">
          {data.reports.length === 1 ? "1 report" : `${data.reports.length} reports`}
        </Body>
        {data.reports.map((r, i) => (
          <YStack key={i} gap={2}>
            <Body>
              {`${REASON_LABELS[r.reason] ?? r.reason}, from @${r.reporterUsername ?? "someone who left"} ${timeAgo(r.createdAt)}`}
            </Body>
            {r.note ? <Body color="$textSoft">{r.note}</Body> : null}
          </YStack>
        ))}
      </YStack>
      <YStack gap={2} role="group" aria-label="Author">
        <Body color="$textMuted" fontWeight="600">{`@${username}`}</Body>
        <Body color="$textSoft">
          {`Joined ${timeAgo(author.joinedAt)}. ${author.strikes12Months} strike${author.strikes12Months === 1 ? "" : "s"} in the last 12 months. Standing: ${author.standing}. ${author.otherOpenCases} open case${author.otherOpenCases === 1 ? "" : "s"}.`}
        </Body>
      </YStack>
      <ErrorText>{error}</ErrorText>
      <ModActionBar
        key={caseKey}
        username={username}
        suggested={data.suggestedAction}
        busy={busy}
        onAction={(d) => void decide(d)}
        onDismiss={() => void finish(() => dismiss(supabase(), caseKey), "dismiss")}
      />
    </YStack>
  );
}

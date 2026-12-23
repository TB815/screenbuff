import { track } from "@screenbuff/analytics";
import {
  act,
  AUTOMATIC_CHECK_LABEL,
  caseAfterRefusal,
  caseContentLines,
  caseHeading,
  claudeNoteLine,
  CheckChangedError,
  checkReasonLabel,
  decideCheck,
  dismiss,
  getCase,
  getRatingsCase,
  hiddenByCheckLines,
  isCaseGone,
  isCheckCase,
  isRatingsCase,
  isStaff,
  mostSeriousReason,
  REASON_LABELS,
  STAFF_FAILED,
  timeAgo,
  type Loaded,
  type ModCase,
  type RatingsCase,
} from "@screenbuff/db";
import { Body, Heading, ModActionBar, type ModDecision } from "@screenbuff/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, NotFound, Unavailable } from "../../components/LoadStates";
import { RatingsCaseBody } from "../../components/RatingsCaseBody";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

/** One of the two, or neither for someone who isn't staff. */
type CaseData = { staff: boolean; data: ModCase | null; ratings?: RatingsCase };

const nullWhenGone = (error: unknown) => {
  if (isCaseGone(error)) return null;
  throw error;
};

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
  // Failing to find out isn't "no": that shows "Try again" instead of sending staff away.
  if (!(await isStaff(client))) {
    return { status: "ok", data: { staff: false, data: null } };
  }
  // A case someone else already closed is gone from the queue.
  if (isRatingsCase(key)) {
    const ratings = await getRatingsCase(client, key).catch(nullWhenGone);
    return ratings
      ? { status: "ok", data: { staff: true, data: null, ratings } }
      : { status: "not_found" };
  }
  const data = await getCase(client, key).catch(nullWhenGone);
  return data ? { status: "ok", data: { staff: true, data } } : { status: "not_found" };
}

/** One reported thing or automatic check, with the actions. Staff only: anyone else is sent back. */
export default function CaseScreen() {
  const router = useRouter();
  const key = decode(useLocalSearchParams<{ caseKey: string }>().caseKey);
  const { loaded, retry, change } = useLoaded(useCallback(() => loadCase(key), [key]));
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
        <CaseBody
          key={key}
          caseKey={key}
          data={loaded.data.data}
          onLatest={(latest) => change(() => ({ staff: true, data: latest }))}
        />
      ) : null}
      {loaded?.status === "ok" && loaded.data.ratings ? (
        <RatingsCaseBody key={key} data={loaded.data.ratings} />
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

function CaseBody({
  caseKey,
  data,
  onLatest,
}: {
  caseKey: string;
  data: ModCase;
  /** The case changed while staff were reading it: show it as it is now. */
  onLatest: (latest: ModCase) => void;
}) {
  const router = useRouter();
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
        const now = await caseAfterRefusal(supabase(), caseKey, check);
        if (now.latest) onLatest(now.latest);
        setClosed(now.gone);
        setError(now.message);
      } else setError(STAFF_FAILED);
      setBusy(false);
      return;
    }
    track("mod_action", { action });
    router.replace("/admin");
  }

  const decide = ({ remove, strike }: ModDecision) =>
    finish(
      () =>
        check
          ? decideCheck(supabase(), check, { approve: false, strike })
          : act(supabase(), caseKey, {
              remove,
              strike,
              reason: mostSeriousReason(data.reports.map((r) => r.reason)),
            }),
      strike ?? "remove",
    );

  return (
    <YStack gap={24}>
      <Heading fontSize={26}>{caseHeading(data)}</Heading>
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
                {`${REASON_LABELS[r.reason] ?? r.reason}, from @${r.reporterUsername ?? "someone who left"} ${timeAgo(r.createdAt)}`}
              </Body>
              {r.note ? <Body color="$textSoft">{r.note}</Body> : null}
            </YStack>
          ))}
        </YStack>
      )}
      <YStack gap={2} role="group" aria-label="Author">
        <Body color="$textMuted" fontWeight="600">{`@${username}`}</Body>
        <Body color="$textSoft">
          {`Joined ${timeAgo(author.joinedAt)}. ${author.strikes12Months} strike${author.strikes12Months === 1 ? "" : "s"} in the last 12 months. Standing: ${author.standing}. ${author.otherOpenCases} open case${author.otherOpenCases === 1 ? "" : "s"}.`}
        </Body>
      </YStack>
      <ErrorText>{error}</ErrorText>
      {closed ? null : (
        <ModActionBar
          // A fresh bar for new words, so a question that was open ("Remove this and ban...?") closes.
          key={check?.version ?? 0}
          kind={check ? (check.status === "rejected" ? "removed" : "check") : "report"}
          username={username}
          // The check wasn't sure, so it suggests nothing (least of all for someone who may be at risk).
          suggested={check?.status === "needs_staff" ? null : data.suggestedAction}
          busy={busy}
          onAction={(d) => void decide(d)}
          onDismiss={() =>
            void finish(
              () =>
                check
                  ? decideCheck(supabase(), check, { approve: true })
                  : dismiss(supabase(), caseKey),
              "dismiss",
            )
          }
        />
      )}
    </YStack>
  );
}

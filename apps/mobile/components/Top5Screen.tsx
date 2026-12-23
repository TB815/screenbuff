import { track } from "@screenbuff/analytics";
import {
  episodeName,
  getMyLogsForTitle,
  getTop5,
  loadTitle,
  myTitleLogs,
  removedTop5Notes,
  safetyErrorCopy,
  SAVE_FAILED_COPY,
  saveTop5,
  seasonName,
  Top5Error,
  TOP5_PROBLEM_COPY,
  top5EditorDraft,
  top5EditorPicks,
  top5Payload,
  validateTop5,
  type Loaded,
  type SeasonWithEpisodes,
  type TitleDetail,
  type Top5EditorPick,
} from "@screenbuff/db";
import {
  Body,
  Button,
  EmptyState,
  episodeCode,
  fontFamilies,
  Heading,
  HeldNote,
  Sheet,
  Tabs,
  Top5Editor,
  type Top5EditorEpisode,
} from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { useAuth } from "../lib/auth";
import { personFrom } from "../lib/auth-state";
import { supabase } from "../lib/supabase";
import { Loading, NotFound, Unavailable } from "./LoadStates";
import { PressRow } from "./PressRow";
import { Scroller } from "./Scroller";
import { TopBar } from "./TopBar";

type Top5Data = { show: TitleDetail; picks: Top5EditorPick[]; hasReview: boolean };

/**
 * The show, and your saved picks for it (from your show review, if you have one). Fails when your sign-in
 * can't be read: saving replaces every note, so the editor must open with the ones being checked.
 */
async function loadTop5(param: string | string[] | undefined): Promise<Loaded<Top5Data>> {
  const client = supabase();
  const loaded = await loadTitle(client, "tv", param);
  if (loaded.status !== "ok") return loaded;
  const show = loaded.data;
  try {
    const { showLog } = myTitleLogs(await getMyLogsForTitle(client, show.id), true);
    const rows = showLog ? await getTop5(client, showLog.id) : [];
    return {
      status: "ok",
      data: { show, picks: top5EditorPicks(show.seasons, rows, episodeCode), hasReview: !!showLog },
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * "Your Top 5" (ui_kits/mobile/Top5Screen.jsx): rank up to five episodes of a show you've rated.
 * An empty slot opens the episode picker (season tabs, then that season's episodes). Same rules,
 * words and analytics as the web's Top5Dialog. Saving goes back to the show, which reloads.
 */
export function Top5Screen({ param }: { param: string | string[] | undefined }) {
  const [loaded, setLoaded] = useState<Loaded<Top5Data> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { state } = useAuth();
  // Loaded per person, so one account's notes never show for the next, and only once that is known:
  // loading again would drop what was picked meanwhile.
  const userId = personFrom(state);

  useEffect(() => {
    let stale = false;
    setLoaded(null);
    if (userId === undefined) return;
    void loadTop5(param).then((next) => {
      if (!stale) setLoaded(next);
    });
    return () => {
      stale = true;
    };
  }, [param, attempt, userId]);

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? (
        <Unavailable onRetry={() => setAttempt((n) => n + 1)} />
      ) : null}
      {loaded?.status === "ok" ? <Top5Body data={loaded.data} /> : null}
    </Scroller>
  );
}

function Top5Body({ data }: { data: Top5Data }) {
  const router = useRouter();
  const { show } = data;
  const [draft] = useState(() => top5EditorDraft(data.picks));
  const [picks, setPicks] = useState<Top5EditorEpisode[]>(draft);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(
    data.hasReview ? undefined : TOP5_PROBLEM_COPY.needs_review,
  );

  async function save() {
    const payload = top5Payload(picks);
    const check = validateTop5(payload);
    if (!check.ok) {
      setError(TOP5_PROBLEM_COPY[check.reason]);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await saveTop5(supabase(), show.id, payload);
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof Top5Error
          ? TOP5_PROBLEM_COPY[e.reason]
          : safetyErrorCopy(e, { fallback: SAVE_FAILED_COPY }),
      );
      return;
    }
    track("top5_saved", { count: payload.length });
    // The show screen reloads when it comes back into view.
    router.back();
  }

  return (
    <YStack gap={16}>
      <Heading fontSize={28}>Your Top 5</Heading>
      <Body color="$textMuted">
        Rank your five favorite episodes of{" "}
        <Body fontWeight="600" color="$text">
          {show.name}
        </Body>
        .
      </Body>
      <Top5Editor
        episodes={picks}
        onChange={(next) => {
          setError(undefined);
          setPicks(next);
        }}
        onAdd={() => setPicking(true)}
      />
      <HeldNote notes={removedTop5Notes(draft, picks)} />
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      <Button label="Save Top 5" loading={busy} onPress={() => void save()} />
      {picking ? (
        <Sheet open title="Pick an episode" onClose={() => setPicking(false)}>
          <EpisodePicker
            seasons={show.seasons}
            picked={new Set(picks.map((p) => p.id))}
            onPick={(episode) => {
              setPicks([...picks, episode]);
              setPicking(false);
            }}
          />
        </Sheet>
      ) : null}
    </YStack>
  );
}

/** Season tabs, then that season's episodes. Episodes already in your Top 5 can't be picked again. */
function EpisodePicker({
  seasons,
  picked,
  onPick,
}: {
  seasons: SeasonWithEpisodes[];
  picked: Set<number>;
  onPick(episode: Top5EditorEpisode): void;
}) {
  const [tab, setTab] = useState(seasons[0] ? seasonName(seasons[0]) : "");
  const season = seasons.find((s) => seasonName(s) === tab) ?? seasons[0];
  if (seasons.length === 0) return <EmptyState title="No episodes listed yet" />;
  return (
    <YStack gap={12} paddingTop={4}>
      <Tabs items={seasons.map(seasonName)} value={tab} onChange={setTab} />
      <YStack role="list" aria-label={tab}>
        {(season?.episodes ?? []).map((ep) => {
          const code = episodeCode(ep.season_number, ep.episode_number);
          const name = episodeName(ep);
          const taken = picked.has(ep.id);
          return (
            <YStack
              key={ep.id}
              opacity={taken ? 0.45 : 1}
              borderBottomWidth={1}
              borderBottomColor="$border"
            >
              <PressRow
                label={`${code}, ${name}${taken ? ", already in your Top 5" : ""}`}
                onPress={() => {
                  if (!taken) onPick({ id: ep.id, title: name, code, note: null });
                }}
              >
                <XStack alignItems="center" gap={12} minHeight={52}>
                  <Body color="$textMuted" width={52} fontFamily={fontFamilies.mono} fontSize={12}>
                    {code}
                  </Body>
                  <Body fontWeight="500">{name}</Body>
                </XStack>
              </PressRow>
            </YStack>
          );
        })}
      </YStack>
    </YStack>
  );
}

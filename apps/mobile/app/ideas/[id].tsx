import {
  canReportIdea,
  findIdea,
  ideaAuthorLabel,
  ideaHasSupporterBadge,
  ideaHeldNotes,
  ideaStatusLabel,
  parseIdeaParam,
  timeAgo,
  type Idea,
  type IdeaVote,
  type Loaded,
} from "@screenbuff/db";
import {
  Badge,
  Body,
  Button,
  EmptyState,
  Heading,
  HeldNote,
  IconButton,
  IdeaStatusTag,
  IdeaVoteButton,
  TextLink,
  textLineHeight,
} from "@screenbuff/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { ReportFlow } from "../../components/safety";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { markMyIdeas, useIdeaVote, votes } from "../../lib/useIdeas";
import { useLoaded } from "../../lib/useLoaded";

async function loadIdea(
  param: string | string[] | undefined,
  username: string | null,
): Promise<Loaded<Idea>> {
  const id = typeof param === "string" ? parseIdeaParam(param) : null;
  const asked = votes.mark();
  const found = id === null ? null : await findIdea(supabase(), id);
  if (!found) return { status: "not_found" };
  const [idea = found] = votes.apply(await markMyIdeas([found], username), asked);
  return { status: "ok", data: idea };
}

/** screenbuff://ideas/{id}, the same link as the website's. A merged idea shows the one it became. */
export default function IdeaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useAuth();
  const username = state.status === "ready" ? state.username : null;
  const { loaded, reload, retry } = useLoaded(
    useCallback(() => loadIdea(id, username), [id, username]),
  );
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <Missing /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? (
        <IdeaBody key={loaded.data.id} idea={loaded.data} onChanged={() => void reload()} />
      ) : null}
    </Scroller>
  );
}

function Missing() {
  const router = useRouter();
  return (
    <EmptyState
      title="This idea isn't here anymore."
      action={
        <Button label="See all ideas" variant="secondary" onPress={() => router.push("/ideas")} />
      }
    >
      The link may be wrong, or it was removed.
    </EmptyState>
  );
}

function IdeaBody({ idea, onChanged }: { idea: Idea; onChanged: () => void }) {
  const router = useRouter();
  const { state } = useAuth();
  const viewer = state.status === "ready" ? state.username : null;
  const [vote, setVote] = useState<IdeaVote>({ voted: idea.voted, votes: idea.votes });
  const [voting, setVoting] = useState(false);
  const [reporting, setReporting] = useState(false);
  const { vote: cast, error } = useIdeaVote();
  const author = ideaAuthorLabel(idea);
  const profile = idea.isTeam || !idea.authorUsername ? null : `/u/${idea.authorUsername}`;

  // Each load brings the newest count (loadIdea keeps a vote that is newer than the load).
  useEffect(() => setVote({ voted: idea.voted, votes: idea.votes }), [idea]);
  useEffect(
    () =>
      votes.subscribe((id, next, saving) => {
        if (id !== idea.id) return;
        setVote(next);
        setVoting(saving);
      }),
    [idea.id],
  );

  return (
    <YStack gap={24}>
      <XStack alignItems="flex-start" gap={16}>
        <IdeaVoteButton
          title={idea.title}
          votes={vote.votes}
          voted={vote.voted}
          voting={voting}
          onVote={() => cast({ id: idea.id, ...vote })}
        />
        <YStack flex={1} minWidth={0} gap={10}>
          <Heading fontSize={24} lineHeight={textLineHeight(28)}>
            {idea.title}
          </Heading>
          <XStack alignItems="center" flexWrap="wrap" columnGap={8} rowGap={6}>
            {profile ? (
              <TextLink href={profile} onPress={() => router.push(profile)} color="$accent">
                {author}
              </TextLink>
            ) : (
              <Body color="$textMuted">{author}</Body>
            )}
            {ideaHasSupporterBadge(idea) ? <Badge kind="supporter" /> : null}
            <Body color="$textMuted" fontSize={13}>
              {timeAgo(idea.createdAt)}
            </Body>
          </XStack>
          <IdeaStatusTag label={ideaStatusLabel(idea.status)} />
        </YStack>
        {canReportIdea(idea, viewer) ? (
          <IconButton icon="flag" label="Report" onPress={() => setReporting(true)} />
        ) : null}
      </XStack>
      <ErrorText>{error}</ErrorText>
      {idea.body ? <Body color="$textSoft">{idea.body}</Body> : null}
      <HeldNote notes={ideaHeldNotes(idea)} />
      {reporting ? (
        <ReportFlow
          subject={{
            target: { kind: "idea", id: idea.id },
            authorName: author,
            authorUsername: idea.authorUsername,
          }}
          onClose={() => setReporting(false)}
          onChanged={onChanged}
        />
      ) : null}
    </YStack>
  );
}

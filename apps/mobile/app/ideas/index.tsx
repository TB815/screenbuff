import { track } from "@screenbuff/analytics";
import {
  IDEA_TABS,
  ideaAuthorLabel,
  ideaErrorCopy,
  ideaHasSupporterBadge,
  ideaHeldNotes,
  ideaStatusLabel,
  suggestIdea,
} from "@screenbuff/db";
import { Body, Button, Heading, IdeaForm, IdeaRow, Sheet, Tabs } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View, YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { ShowMore } from "../../components/ShowMore";
import { TopBar } from "../../components/TopBar";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { useIdeaBoard, useIdeaVote } from "../../lib/useIdeas";

/** The feature board: four tabs of ideas, a vote button on each, and "Suggest an idea". */
export default function Ideas() {
  const router = useRouter();
  const { state } = useAuth();
  const signedIn = state.status === "ready" && state.signedIn;
  const { board, store } = useIdeaBoard();
  const { vote, error, clearError } = useIdeaVote();
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const { tab, ideas } = board;
  const label = IDEA_TABS.find((t) => t.id === tab)?.label;

  async function suggest(title: string, details: string | null) {
    setSuggestError(null);
    try {
      await suggestIdea(supabase(), title, details);
    } catch (e) {
      setSuggestError(ideaErrorCopy(e));
      throw e; // keeps what they typed
    }
    track("idea_suggested");
    setSuggesting(false);
    store.open("new");
  }

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Ideas for Screenbuff</Heading>
      <Button
        label="Suggest an idea"
        onPress={() => {
          if (!signedIn) return router.push("/sign-in");
          setSuggestError(null);
          setSuggesting(true);
        }}
      />
      <Tabs
        items={IDEA_TABS.map((t) => t.label)}
        value={label}
        onChange={(picked) => {
          const next = IDEA_TABS.find((t) => t.label === picked);
          if (!next || next.id === tab) return;
          clearError();
          store.open(next.id);
        }}
      />
      <ErrorText>{error}</ErrorText>
      {ideas && ideas.length > 0 ? (
        <YStack role="list" aria-label={`${label} ideas`}>
          {ideas.map((idea) => (
            <View key={idea.id} role="listitem" borderBottomWidth={1} borderBottomColor="$border">
              <IdeaRow
                title={idea.title}
                href={`/ideas/${idea.id}`}
                onPress={() => router.push(`/ideas/${idea.id}`)}
                votes={idea.votes}
                voted={idea.voted}
                voting={board.voting.has(idea.id)}
                onVote={() => vote(idea)}
                status={ideaStatusLabel(idea.status)}
                author={ideaAuthorLabel(idea)}
                supporter={ideaHasSupporterBadge(idea)}
                notes={ideaHeldNotes(idea)}
              />
            </View>
          ))}
        </YStack>
      ) : null}
      {ideas?.length === 0 ? <Body color="$textMuted">No ideas here yet.</Body> : null}
      {ideas ? (
        <ShowMore list={{ ...board, showMore: () => void store.more() }} />
      ) : board.failed ? (
        <Unavailable onRetry={() => store.open(tab)} />
      ) : (
        <Loading />
      )}
      <Sheet open={suggesting} title="Suggest an idea" onClose={() => setSuggesting(false)}>
        <YStack paddingTop={8}>
          <IdeaForm onSubmit={suggest} error={suggestError} />
        </YStack>
      </Sheet>
    </Scroller>
  );
}

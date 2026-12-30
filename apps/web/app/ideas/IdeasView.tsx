"use client";

import { track } from "@screenbuff/analytics";
import {
  IDEA_TABS,
  ideaAuthorLabel,
  ideaBoard,
  ideaErrorCopy,
  ideaHasSupporterBadge,
  ideaHeldNotes,
  ideaStatusLabel,
  ideaTabFrom,
  ideaVoteLog,
  latestOnly,
  listIdeas,
  suggestIdea,
  toggledIdeaVote,
  voteIdea,
  withIdeaPage,
  withIdeaVote,
  withMyHeldIdeas,
  type Idea,
  type IdeaTab,
  type IdeaVote,
} from "@screenbuff/db";
import { Body, Button, Heading, IdeaForm, IdeaRow, Sheet, Tabs } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { View, XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { Content } from "../components/Content";

/**
 * The boards the server sent that have been on screen. Coming Back to this page can show one of them
 * again from memory, without the tabs changed and votes made since: then we load it afresh.
 */
const alreadyShown = new WeakSet<object>();
const tabInAddress = () => ideaTabFrom(new URLSearchParams(window.location.search).get("tab"));
const tabLabel = (tab: IdeaTab) => IDEA_TABS.find((t) => t.id === tab)?.label;

/** The feature board: four tabs of ideas, a vote button on each, and "Suggest an idea". */
export function IdeasView({
  initial,
  signedIn,
  viewer,
}: {
  /** The first page of the tab in the address; `ideas` is null when it couldn't be loaded. */
  initial: { tab: IdeaTab; ideas: Idea[] | null };
  signedIn: boolean;
  /** The signed-in person's username, or null. */
  viewer: string | null;
}) {
  const router = useRouter();
  const [board, setBoard] = useState(() =>
    alreadyShown.has(initial)
      ? ideaBoard(tabInAddress(), null)
      : ideaBoard(initial.tab, initial.ideas),
  );
  const [loading, setLoading] = useState(() => alreadyShown.has(initial));
  const [failed, setFailed] = useState(initial.ideas === null);
  const [voting, setVoting] = useState<ReadonlySet<number>>(new Set());
  const [voteError, setVoteError] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  // A slow answer for a tab you've left is dropped; one that crosses a vote can't undo the vote.
  const latest = useRef(latestOnly()).current;
  const votes = useRef(ideaVoteLog()).current;

  useEffect(() => {
    latest.cancel();
    if (alreadyShown.has(initial)) {
      void load(tabInAddress(), 0);
      return;
    }
    // New from the server (say, the Ideas link was pressed on another tab).
    alreadyShown.add(initial);
    setBoard(ideaBoard(initial.tab, initial.ideas && votes.apply(initial.ideas, votes.mark())));
    setLoading(false);
    setFailed(initial.ideas === null);
    // `load` is a new function on every draw, but only a new board from the server matters here.
  }, [initial, latest, votes]);

  async function load(tab: IdeaTab, page: number) {
    const request = latest.start();
    const asked = votes.mark();
    setLoading(true);
    setFailed(false);
    setVoteError(null);
    if (page === 0) {
      setBoard(ideaBoard(tab, null));
      // So a reload, or a copied link, opens the same tab.
      window.history.replaceState(null, "", tab === "top" ? "/ideas" : `/ideas?tab=${tab}`);
    }
    try {
      const client = createClient();
      const ideas = await listIdeas(client, tab, page);
      const answer = await withMyHeldIdeas(client, ideas, viewer).catch(() => ideas);
      if (!latest.isCurrent(request)) return;
      const found = votes.apply(answer, asked);
      setBoard((current) => withIdeaPage(current, page, found));
    } catch {
      if (latest.isCurrent(request)) setFailed(true);
    } finally {
      if (latest.isCurrent(request)) setLoading(false);
    }
  }

  async function vote(idea: Idea) {
    if (!signedIn) {
      router.push("/sign-in");
      return;
    }
    const show = (v: IdeaVote) => setBoard((current) => withIdeaVote(current, idea.id, v));
    const after = toggledIdeaVote(idea);
    const on = after.voted;
    if (!votes.start(idea.id, after)) return;
    show(after);
    setVoting((ids) => new Set(ids).add(idea.id));
    setVoteError(null);
    let settled: IdeaVote = { voted: idea.voted, votes: idea.votes };
    try {
      settled = { voted: on, votes: await voteIdea(createClient(), idea.id, on) };
      track("idea_voted", { on });
    } catch (error) {
      setVoteError(ideaErrorCopy(error));
    }
    votes.finish(idea.id, settled);
    show(settled);
    setVoting((ids) => new Set([...ids].filter((id) => id !== idea.id)));
  }

  async function suggest(title: string, details: string | null) {
    setSuggestError(null);
    try {
      await suggestIdea(createClient(), title, details);
    } catch (error) {
      setSuggestError(ideaErrorCopy(error));
      throw error; // keeps what they typed
    }
    track("idea_suggested");
    setSuggesting(false);
    void load("new", 0);
  }

  const { tab, ideas } = board;
  return (
    <Content>
      <YStack gap={24} maxWidth={760}>
        <XStack alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={16}>
          <Heading render="h1" fontSize={32}>
            Ideas for Screenbuff
          </Heading>
          <Button
            label="Suggest an idea"
            onPress={() => {
              if (!signedIn) return router.push("/sign-in");
              setSuggestError(null);
              setSuggesting(true);
            }}
          />
        </XStack>
        <Tabs
          items={IDEA_TABS.map((t) => t.label)}
          value={tabLabel(tab)}
          onChange={(label) => {
            const next = IDEA_TABS.find((t) => t.label === label);
            if (next && next.id !== tab) void load(next.id, 0);
          }}
        />
        {voteError ? (
          <Body role="alert" color="$danger">
            {voteError}
          </Body>
        ) : null}
        {ideas && ideas.length > 0 ? (
          <YStack role="list" aria-label={`${tabLabel(tab)} ideas`}>
            {ideas.map((idea) => (
              <View key={idea.id} role="listitem" borderBottomWidth={1} borderBottomColor="$border">
                <IdeaRow
                  title={idea.title}
                  href={`/ideas/${idea.id}`}
                  votes={idea.votes}
                  voted={idea.voted}
                  voting={voting.has(idea.id)}
                  onVote={() => void vote(idea)}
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
        {!ideas && loading ? <Body color="$textMuted">Loading…</Body> : null}
        {failed ? (
          <YStack gap={12} alignItems="flex-start">
            <Body role="alert" color="$danger">
              We couldn&apos;t load the ideas just now.
            </Body>
            <Button
              label="Try again"
              variant="secondary"
              onPress={() => void load(tab, ideas ? board.page + 1 : 0)}
            />
          </YStack>
        ) : ideas && board.hasMore ? (
          <YStack alignSelf="flex-start">
            <Button
              label="Show more"
              variant="secondary"
              loading={loading}
              onPress={() => void load(tab, board.page + 1)}
            />
          </YStack>
        ) : null}
      </YStack>
      <Sheet open={suggesting} title="Suggest an idea" onClose={() => setSuggesting(false)}>
        <YStack paddingTop={8}>
          <IdeaForm onSubmit={suggest} error={suggestError} />
        </YStack>
      </Sheet>
    </Content>
  );
}

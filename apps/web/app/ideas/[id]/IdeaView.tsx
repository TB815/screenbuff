"use client";

import { track } from "@screenbuff/analytics";
import {
  ideaAuthorLabel,
  ideaErrorCopy,
  ideaHasSupporterBadge,
  ideaStatusLabel,
  voteIdea,
  type Idea,
} from "@screenbuff/db";
import { Badge, Body, Heading, IconButton, IdeaStatusTag, IdeaVoteButton } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { RelativeTime } from "../../components/RelativeTime";
import { ReportFlow } from "../../components/safety";
import { TextLink } from "../../components/TextLink";
import { StaffTools } from "./StaffTools";

/** One idea: vote, status, who suggested it and the details. Staff get their tools underneath. */
export function IdeaView({
  idea,
  viewer,
  signedIn,
  isStaff,
}: {
  idea: Idea;
  /** The signed-in person's username, or null. */
  viewer: string | null;
  signedIn: boolean;
  isStaff: boolean;
}) {
  const router = useRouter();
  const [vote, setVote] = useState({ voted: idea.voted, votes: idea.votes });
  const [status, setStatus] = useState(idea.status);
  const [removed, setRemoved] = useState(false);
  const [voting, setVoting] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const author = ideaAuthorLabel(idea);
  // Nobody to answer for a team idea, or one whose author has left: the database refuses those.
  const canReport =
    signedIn && !idea.isTeam && idea.authorUsername !== null && idea.authorUsername !== viewer;

  async function toggleVote() {
    if (!signedIn) {
      router.push("/sign-in");
      return;
    }
    if (saving.current) return;
    saving.current = true;
    const before = vote;
    const on = !before.voted;
    setVote({ voted: on, votes: Math.max(0, before.votes + (on ? 1 : -1)) });
    setVoting(true);
    setError(null);
    try {
      const votes = await voteIdea(createClient(), idea.id, on);
      setVote({ voted: on, votes });
      track("idea_voted", { on });
    } catch (e) {
      setVote(before);
      setError(ideaErrorCopy(e));
    } finally {
      saving.current = false;
      setVoting(false);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <XStack>
          <TextLink href="/ideas" color="$textMuted">
            Ideas
          </TextLink>
        </XStack>
        <XStack alignItems="flex-start" gap={16}>
          {removed ? null : (
            <IdeaVoteButton
              title={idea.title}
              votes={vote.votes}
              voted={vote.voted}
              voting={voting}
              onVote={() => void toggleVote()}
            />
          )}
          <YStack flex={1} minWidth={0} gap={10}>
            <Heading render="h1" fontSize={28}>
              {idea.title}
            </Heading>
            <XStack alignItems="center" flexWrap="wrap" columnGap={8} rowGap={6}>
              {idea.isTeam || !idea.authorUsername ? (
                <Body color="$textMuted">{author}</Body>
              ) : (
                <TextLink href={`/u/${encodeURIComponent(idea.authorUsername)}`}>{author}</TextLink>
              )}
              {ideaHasSupporterBadge(idea) ? <Badge kind="supporter" /> : null}
              <Body color="$textMuted" fontSize={13}>
                <RelativeTime iso={idea.createdAt} />
              </Body>
            </XStack>
            <IdeaStatusTag label={ideaStatusLabel(status)} />
          </YStack>
          {canReport ? (
            <IconButton icon="flag" label="Report" onPress={() => setReporting(true)} />
          ) : null}
        </XStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {idea.body ? (
          <Body color="$textSoft" whiteSpace="pre-wrap">
            {idea.body}
          </Body>
        ) : null}
        {isStaff ? (
          <StaffTools
            idea={{ id: idea.id, status }}
            removed={removed}
            onStatus={setStatus}
            onRemoved={setRemoved}
          />
        ) : null}
      </YStack>
      {reporting ? (
        <ReportFlow
          subject={{
            target: { kind: "idea", id: idea.id },
            authorName: author,
            authorUsername: idea.authorUsername,
          }}
          onClose={() => setReporting(false)}
        />
      ) : null}
    </Content>
  );
}

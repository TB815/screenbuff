"use client";

import {
  heldFormNotes,
  leaveList,
  listErrorCopy,
  type ListDetail,
  type ListExtras,
} from "@screenbuff/db";
import { Body, Button, HeldNote } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Comments } from "../../components/Comments";
import { Content } from "../../components/Content";
import { ReportFlow } from "../../components/safety";
import { InviteBanner } from "./InviteBanner";
import { ListEditor } from "./ListEditor";
import { ListHeader } from "./ListHeader";
import { OwnerTools } from "./OwnerTools";

/**
 * /list/[id]: the header (name, who made it, likes), an invitation banner if you were invited,
 * the titles (editable by the owner and collaborators), the owner's tools, then comments.
 */
export function ListView({
  list,
  viewer,
  isOwner,
  invited,
  pendingInvites,
  comments,
}: {
  list: ListDetail;
  viewer: { id: string; username: string | null } | null;
} & ListExtras) {
  const router = useRouter();
  const ownerName = list.owner.username ?? "";
  const collaborating = !!viewer && list.collaborators.some((c) => c.id === viewer.id);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const ownerLabel = list.owner.display_name || `@${list.owner.username}`;

  async function leave() {
    setLeaveError(null);
    try {
      await leaveList(createClient(), list.id);
    } catch (e) {
      setLeaveError(listErrorCopy(e));
    }
    router.refresh();
  }

  return (
    <Content>
      <YStack gap={32} maxWidth={760}>
        <ListHeader
          listId={list.id}
          name={list.name}
          description={list.description}
          owner={list.owner}
          collaborators={list.collaborators}
          likeCount={list.likeCount}
          likedByMe={list.likedByMe}
          canLike={!isOwner}
          signedIn={!!viewer}
          onReport={viewer && !isOwner ? () => setReporting(true) : undefined}
        />
        <HeldNote lines={heldFormNotes(list.held)} />
        {reporting ? (
          <ReportFlow
            subject={{
              target: { kind: "list", id: list.id },
              authorName: ownerLabel,
              authorUsername: list.owner.username,
            }}
            onClose={() => setReporting(false)}
          />
        ) : null}
        {invited ? <InviteBanner listId={list.id} owner={ownerName} /> : null}
        <ListEditor
          listId={list.id}
          entries={list.entries}
          ranked={list.isRanked}
          collaborative={list.isCollaborative}
          canEdit={list.canEdit}
        />
        {isOwner && viewer?.username ? (
          <OwnerTools
            listId={list.id}
            settings={{
              name: list.name,
              description: list.description,
              ranked: list.isRanked,
              collaborative: list.isCollaborative,
            }}
            owner={{ id: viewer.id, username: viewer.username }}
            collaborators={list.collaborators}
            pendingInvites={pendingInvites}
          />
        ) : null}
        {collaborating ? (
          <YStack gap={8} alignItems="flex-start">
            <Button label="Leave this list" variant="ghost" onPress={() => void leave()} />
            {leaveError ? (
              <Body role="alert" color="$danger">
                {leaveError}
              </Body>
            ) : null}
          </YStack>
        ) : null}
        <Comments
          target={{ listId: list.id }}
          comments={comments}
          signedIn={!!viewer}
          viewerId={viewer?.id ?? null}
          ownerName={ownerLabel}
        />
      </YStack>
    </Content>
  );
}

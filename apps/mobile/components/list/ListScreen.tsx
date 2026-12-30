import {
  getList,
  getListExtras,
  heldFormNotes,
  leaveList,
  listErrorCopy,
  parseListParam,
  type ListDetail,
  type ListExtras,
  type Loaded,
} from "@screenbuff/db";
import { Button, HeldNote } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { YStack } from "tamagui";
import { useAuth } from "../../lib/auth";
import { withListNote, withListSettings } from "../../lib/saved-edits";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";
import { Comments } from "../Comments";
import { ErrorText } from "../ErrorText";
import { Loading, NotFound, Unavailable } from "../LoadStates";
import { Scroller } from "../Scroller";
import { TopBar } from "../TopBar";
import { ReportFlow } from "../safety";
import { InviteBanner } from "./InviteBanner";
import { ListEditor } from "./ListEditor";
import { ListHeader } from "./ListHeader";
import { OwnerTools } from "./OwnerTools";

type ListData = { list: ListDetail } & ListExtras;

async function loadList(
  param: string | string[] | undefined,
  viewerId: string | null,
): Promise<Loaded<ListData>> {
  const id = typeof param === "string" ? parseListParam(param) : null;
  if (id === null) return { status: "not_found" };
  const client = supabase();
  const list = await getList(client, id);
  if (!list) return { status: "not_found" };
  return { status: "ok", data: { list, ...(await getListExtras(client, list, viewerId)) } };
}

type Viewer = { id: string; username: string | null } | null;

/** A list (ui_kits/mobile/ProfileTabs.jsx ListScreen). Signed out, you can look but not change. */
export function ListScreen({ param }: { param: string | string[] | undefined }) {
  const { state } = useAuth();
  const viewer: Viewer =
    state.status === "ready" && state.userId
      ? { id: state.userId, username: state.username }
      : null;
  const viewerId = viewer?.id ?? null;
  const { loaded, reload, retry, change } = useLoaded(
    useCallback(() => loadList(param, viewerId), [param, viewerId]),
  );
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? (
        <ListBody data={loaded.data} viewer={viewer} reload={reload} change={change} />
      ) : null}
    </Scroller>
  );
}

/**
 * The header (name, who made it, likes), an invitation banner if you were invited, the titles
 * (editable by the owner and collaborators), the owner's tools, then comments.
 */
function ListBody({
  data: { list, isOwner, invited, pendingInvites, comments },
  viewer,
  reload,
  change,
}: {
  data: ListData;
  viewer: Viewer;
  reload: () => Promise<void>;
  /** Shows something just saved at once, so its form opens with it even if loading again fails. */
  change: (edit: (data: ListData) => ListData) => void;
}) {
  const router = useRouter();
  const collaborating = !!viewer && list.collaborators.some((c) => c.id === viewer.id);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const ownerLabel = list.owner.display_name || `@${list.owner.username}`;

  async function leave() {
    setLeaveError(null);
    try {
      await leaveList(supabase(), list.id);
    } catch (e) {
      setLeaveError(listErrorCopy(e));
    }
    void reload();
  }

  return (
    <YStack gap={24}>
      <ListHeader
        list={list}
        canLike={!isOwner}
        signedIn={!!viewer}
        onChanged={() => void reload()}
        onReport={viewer && !isOwner ? () => setReporting(true) : undefined}
      />
      <HeldNote notes={heldFormNotes(list.held)} />
      {reporting ? (
        <ReportFlow
          subject={{
            target: { kind: "list", id: list.id },
            authorName: ownerLabel,
            authorUsername: list.owner.username,
          }}
          onClose={() => setReporting(false)}
          onChanged={() => void reload()}
        />
      ) : null}
      {invited ? (
        <InviteBanner listId={list.id} owner={list.owner.username ?? ""} onAnswered={reload} />
      ) : null}
      <ListEditor
        listId={list.id}
        entries={list.entries}
        ranked={list.isRanked}
        collaborative={list.isCollaborative}
        canEdit={list.canEdit}
        onNoteSaved={(titleId, note) =>
          change((data) => ({ ...data, list: withListNote(data.list, titleId, note) }))
        }
        reload={reload}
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
          onChanged={() => void reload()}
          onEdited={(input) => {
            change((data) => ({ ...data, list: withListSettings(data.list, input) }));
            void reload();
          }}
          onDeleted={() => router.replace(`/u/${viewer.username}?tab=lists`)}
        />
      ) : null}
      {collaborating ? (
        <YStack gap={8}>
          <Button label="Leave this list" variant="ghost" onPress={() => void leave()} />
          <ErrorText>{leaveError}</ErrorText>
        </YStack>
      ) : null}
      <Comments
        target={{ listId: list.id }}
        comments={comments}
        signedIn={!!viewer}
        viewerId={viewer?.id ?? null}
        ownerName={ownerLabel}
        onChanged={() => void reload()}
      />
    </YStack>
  );
}

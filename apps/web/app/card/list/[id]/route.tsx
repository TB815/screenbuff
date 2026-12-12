import { getList, parseReviewParam } from "@screenbuff/db";
import { cardViewer, shapeParam, siteHost } from "../../../../lib/cards/client";
import { listCardProps, parseShape } from "../../../../lib/cards/props";
import { cardResponse, hiddenCard, signInNeeded } from "../../../../lib/cards/render";

export const runtime = "nodejs";

/** /card/list/{list id}?shape=...: a list's card (up to 4 posters, its name and count). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const listId = parseReviewParam((await params).id);
  if (listId === null) return hiddenCard();
  const viewer = await cardViewer(request);
  if (!viewer) return signInNeeded();
  // The same loader as the list's page: null when it's missing, removed or hidden.
  const list = await getList(viewer.client, listId);
  if (!list) return hiddenCard();
  return cardResponse(
    listCardProps(list, siteHost()),
    parseShape(shapeParam(request)),
    viewer.viewerId !== null,
  );
}

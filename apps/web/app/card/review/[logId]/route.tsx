import { getLogCard, parseReviewParam } from "@screenbuff/db";
import { cardViewer, shapeParam, siteHost } from "../../../../lib/cards/client";
import { parseShape, reviewCardProps } from "../../../../lib/cards/props";
import { cardResponse, hiddenCard, signInNeeded } from "../../../../lib/cards/render";

export const runtime = "nodejs";

/** /card/review/{log id}?shape=story|square|link: a review's share card. */
export async function GET(request: Request, { params }: { params: Promise<{ logId: string }> }) {
  const logId = parseReviewParam((await params).logId);
  if (logId === null) return hiddenCard();
  const viewer = await cardViewer(request);
  if (!viewer) return signInNeeded();
  // The viewer's own client: RLS (can_see_user) hides private and blocked people's logs.
  const log = await getLogCard(viewer.client, logId);
  if (!log) return hiddenCard();
  return cardResponse(
    reviewCardProps(log, siteHost()),
    parseShape(shapeParam(request)),
    viewer.viewerId !== null,
  );
}

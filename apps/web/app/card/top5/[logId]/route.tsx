import { getLogCard, getTop5Episodes, parseReviewParam } from "@screenbuff/db";
import { cardViewer, shapeParam, siteHost } from "../../../../lib/cards/client";
import { parseShape, top5CardProps } from "../../../../lib/cards/props";
import { cardResponse, hiddenCard, signInNeeded } from "../../../../lib/cards/render";

export const runtime = "nodejs";

/** /card/top5/{show log id}?shape=...: a show's Top 5 episodes card. */
export async function GET(request: Request, { params }: { params: Promise<{ logId: string }> }) {
  const logId = parseReviewParam((await params).logId);
  if (logId === null) return hiddenCard();
  const viewer = await cardViewer(request);
  if (!viewer) return signInNeeded();
  const log = await getLogCard(viewer.client, logId);
  if (!log || log.kind !== "show") return hiddenCard();
  // The picks follow the log's visibility (top5_picks RLS).
  const picks = await getTop5Episodes(viewer.client, logId);
  if (picks.length === 0) return hiddenCard();
  return cardResponse(
    top5CardProps(log, picks, siteHost()),
    parseShape(shapeParam(request)),
    viewer.viewerId !== null,
  );
}

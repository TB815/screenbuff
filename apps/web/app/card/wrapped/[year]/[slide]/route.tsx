import { getUsernameById, getWrapped, WrappedError, wrappedSlides } from "@screenbuff/db";
import { cardViewer, shapeParam, siteHost } from "../../../../../lib/cards/client";
import { parseShape, wrappedCardProps } from "../../../../../lib/cards/props";
import { cardResponse, hiddenCard, signInNeeded } from "../../../../../lib/cards/render";

export const runtime = "nodejs";

/**
 * /card/wrapped/{year}/{slide}?shape=...: one slide (1 = the first) of the signed-in person's own
 * Wrapped. There is no way to ask for anyone else's.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ year: string; slide: string }> },
) {
  const viewer = await cardViewer(request);
  if (!viewer?.viewerId) return signInNeeded();
  const { year, slide } = await params;
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(slide)) return hiddenCard();
  // No Wrapped can exist outside these years; don't ask the database.
  if (Number(year) < 2000 || Number(year) > 2100) return hiddenCard();
  let wrapped;
  try {
    wrapped = await getWrapped(viewer.client, Number(year));
  } catch (error) {
    if (error instanceof WrappedError) return hiddenCard(); // not open yet, or no logs
    throw error;
  }
  const username = await getUsernameById(viewer.client, viewer.viewerId);
  const props =
    username && wrappedCardProps(wrappedSlides(wrapped), Number(slide), username, siteHost());
  if (!props) return hiddenCard();
  return cardResponse(props, parseShape(shapeParam(request)), true);
}

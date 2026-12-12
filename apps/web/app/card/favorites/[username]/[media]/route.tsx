import { decodeParam, getFavorites, getProfileAccess } from "@screenbuff/db";
import { cardViewer, shapeParam, siteHost } from "../../../../../lib/cards/client";
import { favoritesCardProps, parseShape } from "../../../../../lib/cards/props";
import { cardResponse, hiddenCard, signInNeeded } from "../../../../../lib/cards/render";

export const runtime = "nodejs";

/** /card/favorites/{username}/{movie|tv}?shape=...: someone's Five Favorites. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string; media: string }> },
) {
  const { username, media } = await params;
  if (media !== "movie" && media !== "tv") return hiddenCard();
  const viewer = await cardViewer(request);
  if (!viewer) return signInNeeded();
  // The same check as the profile page (can_see_user, blocks and suspensions included).
  const access = await getProfileAccess(viewer.client, decodeParam(username), viewer.viewerId);
  if (!access?.canSee) return hiddenCard();
  const titles = (await getFavorites(viewer.client, access.profile.id))[media];
  if (titles.length === 0) return hiddenCard();
  return cardResponse(
    favoritesCardProps(access.username, media, titles, siteHost()),
    parseShape(shapeParam(request)),
    viewer.viewerId !== null,
  );
}

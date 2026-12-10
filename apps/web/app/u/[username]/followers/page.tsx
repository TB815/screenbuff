import type { Metadata } from "next";
import { decodeParam } from "../../../../lib/loaders";
import { PeoplePage } from "../PeoplePage";

type Params = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  return { title: `Followers · @${decodeParam(username)}` };
}

export default async function FollowersPage({ params }: Params) {
  const { username } = await params;
  return <PeoplePage param={username} kind="followers" />;
}

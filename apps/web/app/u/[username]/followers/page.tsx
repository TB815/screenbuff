import type { Metadata } from "next";
import { decodeParam } from "../../../../lib/loaders";
import { PeoplePage } from "../PeoplePage";

type Params = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  // People lists are never listed (a private account's must not be): say so here too.
  return {
    title: `Followers · @${decodeParam(username)}`,
    robots: { index: false, follow: false },
  };
}

export default async function FollowersPage({ params }: Params) {
  const { username } = await params;
  return <PeoplePage param={username} kind="followers" />;
}

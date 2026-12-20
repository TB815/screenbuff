import { ideaTabFrom, listIdeas, withMyHeldIdeas } from "@screenbuff/db";
import type { Metadata } from "next";
import { loadViewer } from "../../lib/loaders";
import { previewMetadata } from "../../lib/seo";
import { createClient } from "../../lib/supabase/server";
import { IdeasView } from "./IdeasView";

type Props = { searchParams: Promise<{ tab?: string | string[] }> };

export function generateMetadata(): Metadata {
  return previewMetadata({
    title: "Ideas",
    description: "Suggest an idea for Screenbuff and vote on what gets built next.",
    path: "/ideas",
  });
}

/** /ideas: the feature board. Anyone can read it; suggesting and voting need an account. */
export default async function IdeasPage({ searchParams }: Props) {
  const tab = ideaTabFrom((await searchParams).tab);
  const client = await createClient();
  const [viewer, ideas] = await Promise.all([
    loadViewer().catch(() => null),
    listIdeas(client, tab).catch((error: unknown) => {
      console.error("The ideas board failed to load", error);
      return null;
    }),
  ]);
  const username = viewer?.username ?? null;
  // Only marks your own ideas that others can't see yet: without it the board still works.
  const marked = ideas && (await withMyHeldIdeas(client, ideas, username).catch(() => ideas));
  return <IdeasView initial={{ tab, ideas: marked }} signedIn={!!viewer} viewer={username} />;
}

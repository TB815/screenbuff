import { getIdea, parseIdeaParam, withMyHeldIdeas } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { loadStaffOpenCount, loadViewer } from "../../../lib/loaders";
import { ideaPreview, notFoundMetadata, previewMetadata } from "../../../lib/seo";
import { createClient } from "../../../lib/supabase/server";
import { IdeaView } from "./IdeaView";

type Props = { params: Promise<{ id: string }> };

// Cached per request, so generateMetadata and the page share one lookup. The visitor's own
// client, so the database decides whether they can see it.
const loadIdea = cache(async (param: string) => {
  const id = parseIdeaParam(param);
  return id === null ? null : getIdea(await createClient(), id);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadIdea((await params).id);
  return found?.kind === "idea" ? previewMetadata(ideaPreview(found.idea)) : notFoundMetadata();
}

/** /ideas/{id}: one idea in full. One that was merged away leads to the idea it became. */
export default async function IdeaPage({ params }: Props) {
  const found = await loadIdea((await params).id);
  if (!found) notFound();
  if (found.kind === "merged") redirect(`/ideas/${found.mergedInto}`);
  const [viewer, staffCount] = await Promise.all([
    loadViewer().catch(() => null),
    loadStaffOpenCount(),
  ]);
  const username = viewer?.username ?? null;
  const [idea = found.idea] = await withMyHeldIdeas(
    await createClient(),
    [found.idea],
    username,
  ).catch(() => []);
  return (
    <IdeaView
      // A fresh view for each idea, so nothing carries over when one leads to another.
      key={found.idea.id}
      idea={idea}
      viewer={username}
      signedIn={!!viewer}
      // Null for everyone but staff. The database checks every staff action again.
      isStaff={staffCount !== null}
    />
  );
}

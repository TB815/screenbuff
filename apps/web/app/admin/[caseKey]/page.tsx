import { getCase, isCaseGone, isStaff } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { CaseView } from "./CaseView";

type Props = { params: Promise<{ caseKey: string }> };

export function generateMetadata(): Metadata {
  return { title: "Moderation case" };
}

/** /admin/{case key}: one reported thing, with the actions. Staff only. */
export default async function CasePage({ params }: Props) {
  const key = decodeParam((await params).caseKey);
  const client = await createClient();
  if (!(await isStaff(client).catch(() => false))) notFound();
  // A case someone else already closed is gone from the queue.
  const moderationCase = await getCase(client, key).catch((error: unknown) => {
    if (isCaseGone(error)) return null;
    throw error;
  });
  if (!moderationCase) notFound();
  return <CaseView key={key} caseKey={key} initial={moderationCase} />;
}

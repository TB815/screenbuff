import { getCase, getRatingsCase, isCaseGone, isRatingsCase, isStaff } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { CaseView } from "./CaseView";
import { RatingsCaseView } from "./RatingsCaseView";

type Props = { params: Promise<{ caseKey: string }> };

export function generateMetadata(): Metadata {
  return { title: "Moderation case" };
}

const nullWhenGone = (error: unknown) => {
  if (isCaseGone(error)) return null;
  throw error;
};

/** /admin/{case key}: one reported thing or automatic check, with the actions. Staff only. */
export default async function CasePage({ params }: Props) {
  const key = decodeParam((await params).caseKey);
  const client = await createClient();
  if (!(await isStaff(client).catch(() => false))) notFound();
  // A case someone else already closed is gone from the queue.
  if (isRatingsCase(key)) {
    const ratings = await getRatingsCase(client, key).catch(nullWhenGone);
    if (!ratings) notFound();
    return <RatingsCaseView key={key} data={ratings} />;
  }
  const moderationCase = await getCase(client, key).catch(nullWhenGone);
  if (!moderationCase) notFound();
  return <CaseView key={key} caseKey={key} initial={moderationCase} />;
}

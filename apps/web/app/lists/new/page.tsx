import type { Metadata } from "next";
import { NewListForm } from "./NewListForm";

export function generateMetadata(): Metadata {
  return { title: "New list" };
}

type Props = { searchParams: Promise<{ add?: string }> };

// proxy.ts keeps signed-out visitors off /lists, so there is always someone signed in here.
// ?add={titleId} (from a title page's "Add to list") puts that title in the new list.
export default async function NewListPage({ searchParams }: Props) {
  const { add } = await searchParams;
  const titleId = add && /^\d+$/.test(add) ? Number(add) : null;
  return <NewListForm addTitleId={titleId} />;
}

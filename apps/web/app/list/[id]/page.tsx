import { getList, getListExtras, listPath, parseListParam, type ListDetail } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { decodeParam, loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { ListView } from "./ListView";

type Props = { params: Promise<{ id: string }> };

// Cached per request, so generateMetadata and the page share one lookup.
const loadList = cache(async (param: string): Promise<ListDetail | null> => {
  const id = parseListParam(decodeParam(param));
  return id === null ? null : getList(await createClient(), id);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const list = await loadList((await params).id);
  if (!list) return { title: "Not found" };
  return { title: list.name, description: list.description ?? undefined };
}

/** /list/{id}-{slug}. A bare id or an old name moves to the right address for good. */
export default async function ListPage({ params }: Props) {
  const { id: param } = await params;
  const list = await loadList(param);
  if (!list) notFound();
  const canonical = listPath(list.id, list.name);
  if (`/list/${decodeParam(param)}` !== canonical) permanentRedirect(canonical);

  const client = await createClient();
  const viewer = await loadViewer().catch(() => null);
  const extras = await getListExtras(client, list, viewer?.id ?? null);

  return (
    <ListView
      list={list}
      viewer={viewer ? { id: viewer.id, username: viewer.username } : null}
      {...extras}
    />
  );
}

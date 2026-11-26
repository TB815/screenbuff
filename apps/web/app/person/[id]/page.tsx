import { personPath } from "@screenbuff/catalog";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { decodeParam, loadPerson, loadSeenTitleIds, loadViewer } from "../../../lib/loaders";
import { Unavailable } from "../../components/Unavailable";
import { PersonView } from "./PersonView";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await loadPerson((await params).id);
  return { title: loaded.status === "ok" ? loaded.data.name : "Not found" };
}

export default async function PersonRoute({ params }: Props) {
  const { id } = await params;
  const loaded = await loadPerson(id);
  if (loaded.status === "not_found") notFound();
  if (loaded.status === "unavailable") return <Unavailable />;

  const person = loaded.data;
  const canonical = personPath(person);
  if (`/person/${decodeParam(id)}` !== canonical) permanentRedirect(canonical);

  const viewer = await loadViewer().catch(() => null);
  const titleIds = Object.values(person.credits).flatMap((group) => group.map((c) => c.title.id));
  // Only for signed-in people; null hides "You've seen X of Y".
  const seen = viewer ? await loadSeenTitleIds(viewer.id, [...new Set(titleIds)]) : null;
  return <PersonView person={person} seenTitleIds={seen} />;
}

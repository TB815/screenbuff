import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadViewer } from "../../../lib/loaders";
import { StartForm } from "./StartForm";

export function generateMetadata(): Metadata {
  return { title: "Before you start" };
}

/** The join step. proxy.ts sends people here until they have agreed, and away from here afterwards. */
export default async function StartPage() {
  const viewer = await loadViewer();
  if (!viewer) redirect("/sign-in");
  return <StartForm existing={viewer.username !== null} />;
}

import type { Metadata } from "next";
import { ExportView } from "./ExportView";

export function generateMetadata(): Metadata {
  return { title: "Download your data" };
}

// proxy.ts keeps signed-out visitors off /settings.
export default function ExportPage() {
  return <ExportView />;
}

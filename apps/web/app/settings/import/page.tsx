import { getLatestImport } from "@screenbuff/db";
import type { ImportSource } from "@screenbuff/importers";
import type { Metadata } from "next";
import { createClient } from "../../../lib/supabase/server";
import { ImportView } from "./ImportView";

export function generateMetadata(): Metadata {
  return { title: "Import your history" };
}

// proxy.ts keeps signed-out visitors off /settings, so there is always someone signed in here.
export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const [{ from }, client] = await Promise.all([searchParams, createClient()]);
  // Reopening the page shows the newest import again, running or finished.
  const jobId = await getLatestImport(client).catch(() => null);
  let source: ImportSource | null = null;
  if (jobId !== null) {
    const { data } = await client
      .from("import_jobs")
      .select("source")
      .eq("id", jobId)
      .maybeSingle();
    source = (data?.source as ImportSource | undefined) ?? null;
  }
  return (
    <ImportView initialJobId={jobId} initialSource={source} fromWelcome={from === "welcome"} />
  );
}

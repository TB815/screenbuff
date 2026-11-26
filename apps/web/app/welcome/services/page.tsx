import { getMyStreamingServices, listStreamingProviders } from "@screenbuff/db";
import type { Metadata } from "next";
import { loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { ServicesForm } from "./ServicesForm";

export function generateMetadata(): Metadata {
  return { title: "Which services do you have?" };
}

export default async function ServicesPage() {
  const client = await createClient();
  const [providers, mine, viewer] = await Promise.all([
    listStreamingProviders(client),
    getMyStreamingServices(client),
    loadViewer(),
  ]);
  return (
    <ServicesForm
      providers={providers.map((p) => ({
        id: p.id,
        name: p.name,
        display_priority: p.display_priority,
      }))}
      initial={mine}
      alreadyOnboarded={!!viewer?.onboarded_at}
    />
  );
}

import { APP_NAME } from "@screenbuff/config";
import { getLegalPage } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { loadLegalLinks } from "../../../lib/loaders";
import { pageRobots } from "../../../lib/seo";
import { createClient } from "../../../lib/supabase/server";
import { Content } from "../../components/Content";
import { LegalView } from "./LegalView";

type Props = { params: Promise<{ doc: string }> };

const load = cache(async (doc: string) => getLegalPage(await createClient(), doc));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await load((await params).doc);
  if (!page) return { title: "Page not found" };
  return {
    title: page.title,
    description: `${page.title} for ${APP_NAME}.`,
    // Public on purpose, so it opts in to indexing (the layout default is noindex).
    robots: pageRobots(),
  };
}

/** /legal/privacy and the others: public, and not found until they are published. */
export default async function LegalDocPage({ params }: Props) {
  const page = await load((await params).doc);
  if (!page) notFound();
  const links = await loadLegalLinks();
  return (
    <Content>
      <LegalView title={page.title} body={page.body} published={links.map((link) => link.slug)} />
    </Content>
  );
}

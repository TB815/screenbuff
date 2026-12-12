import type { MetadataRoute } from "next";
import { siteUrl } from "../lib/seo";
import { sitemapEntries, sitemapIds } from "../lib/sitemap";
import { createAnonClient } from "../lib/supabase/anon";

// Read from the database when asked, never while building (the build has no database).
export const dynamic = "force-dynamic";

export async function generateSitemaps(): Promise<{ id: number }[]> {
  return sitemapIds(createAnonClient()).catch(() => [{ id: 0 }]);
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const entries = await sitemapEntries(createAnonClient(), Number(await props.id), siteUrl());
  return entries ?? [];
}

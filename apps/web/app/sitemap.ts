import type { MetadataRoute } from "next";
import { siteUrl } from "../lib/seo";
import { sitemapEntries, sitemapIds } from "../lib/sitemap";
import { createAnonClient } from "../lib/supabase/anon";

// Signed-out reads only, so one cached copy for everyone is safe. Rebuilt at most hourly.
export const revalidate = 3600;

export async function generateSitemaps(): Promise<{ id: number }[]> {
  // If the list can't be read right now (say, during a build with no database), start with the
  // first file; the others are made when asked for.
  return sitemapIds(createAnonClient()).catch(() => [{ id: 0 }]);
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const entries = await sitemapEntries(createAnonClient(), Number(await props.id), siteUrl());
  return entries ?? [];
}

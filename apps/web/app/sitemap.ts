import type { MetadataRoute } from "next";
import { siteUrl } from "../lib/seo";
import { safeSitemapEntries, sitemapIds } from "../lib/sitemap";
import { createAnonClient } from "../lib/supabase/anon";

// Read from the database when asked, never while building (the build, and CI's build, have no
// database). The hour of caching comes from the Cache-Control header in next.config.ts.
export const dynamic = "force-dynamic";

export async function generateSitemaps(): Promise<{ id: number }[]> {
  // If the list can't be read right now (say, during a build with no database), start with the
  // first file; the others are made when asked for.
  return sitemapIds(createAnonClient()).catch(() => [{ id: 0 }]);
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  return safeSitemapEntries(createAnonClient(), Number(await props.id), siteUrl());
}

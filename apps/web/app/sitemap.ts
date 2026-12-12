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
  // createAnonClient throws when the build has no database settings, so it is inside the try too.
  try {
    return await sitemapIds(createAnonClient());
  } catch {
    return [{ id: 0 }];
  }
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  try {
    return await safeSitemapEntries(createAnonClient(), id, siteUrl());
  } catch (error) {
    console.error("sitemap: could not build file", id, error);
    return [];
  }
}

import type { MetadataRoute } from "next";
import { indexable, siteUrl } from "../lib/seo";
import { sitemapIds } from "../lib/sitemap";
import { createAnonClient } from "../lib/supabase/anon";

// Answered per request: the sitemap list changes as the catalog grows, and the setting is read
// when the page is asked for.
export const dynamic = "force-dynamic";

/** What crawlers may fetch. Everything is closed until SITE_INDEXING is turned on. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!indexable()) return { rules: { userAgent: "*", disallow: "/" } };

  const site = siteUrl();
  // If the list can't be read right now, point at the first file rather than failing the page.
  const ids = await sitemapIds(createAnonClient()).catch(() => [{ id: 0 }]);
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/settings", "/home", "/notifications", "/card", "/welcome"],
    },
    sitemap: ids.map(({ id }) => `${site}/sitemap/${id}.xml`),
  };
}

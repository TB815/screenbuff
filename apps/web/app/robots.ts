import type { MetadataRoute } from "next";
import { indexable, siteUrl } from "../lib/seo";

// Rebuilt at most once an hour. It reads no database: the sitemap list is /sitemap.xml.
export const revalidate = 3600;

/** What crawlers may fetch. Everything is closed until SITE_INDEXING is turned on. */
export default function robots(): MetadataRoute.Robots {
  if (!indexable()) return { rules: { userAgent: "*", disallow: "/" } };

  return {
    // /card is left open on purpose: link-preview robots (Slack, X, iMessage) must fetch the
    // share-card images named in og:image. The card pages themselves are images, not pages.
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/settings", "/home", "/notifications", "/welcome"],
    },
    sitemap: `${siteUrl()}/sitemap-index.xml`,
  };
}

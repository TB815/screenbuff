import { siteUrl } from "../../lib/seo";
import { sitemapIds } from "../../lib/sitemap";
import { createAnonClient } from "../../lib/supabase/anon";

// The list of sitemap files that robots.txt points at. Read when asked, never while building;
// cached for an hour by the Cache-Control header in next.config.ts.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const site = siteUrl();
  // Deploy-gap and outage fallback: if the list can't be read, name the first file.
  const ids = await Promise.resolve()
    .then(() => sitemapIds(createAnonClient()))
    .catch(() => [{ id: 0 }]);
  const files = ids.map(({ id }) => `  <sitemap><loc>${site}/sitemap/${id}.xml</loc></sitemap>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.join("\n")}\n</sitemapindex>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}

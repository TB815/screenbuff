import { siteUrl } from "../../lib/seo";
import { sitemapIds } from "../../lib/sitemap";
import { createAnonClient } from "../../lib/supabase/anon";

// The list of sitemap files that robots.txt points at. Rebuilt at most hourly.
export const revalidate = 3600;

export async function GET(): Promise<Response> {
  const site = siteUrl();
  // Deploy-gap and outage fallback: if the list can't be read, name the first file.
  const ids = await sitemapIds(createAnonClient()).catch(() => [{ id: 0 }]);
  const files = ids.map(({ id }) => `  <sitemap><loc>${site}/sitemap/${id}.xml</loc></sitemap>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.join("\n")}\n</sitemapindex>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}

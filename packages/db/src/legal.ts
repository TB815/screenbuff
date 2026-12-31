import type { ScreenbuffClient } from "./client";

/** The legal pages, in the order they are listed. Each exists only once it has been published. */
export const LEGAL_SLUGS = [
  "privacy",
  "terms",
  "copyright",
  "intimate-images",
  "delete-account",
  "supporter-terms",
] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export interface LegalLink {
  slug: LegalSlug;
  title: string;
}
export interface LegalPage {
  title: string;
  /** Markdown; LegalText in @screenbuff/ui draws it. */
  body: string;
}

const isLegalSlug = (slug: string): slug is LegalSlug =>
  (LEGAL_SLUGS as readonly string[]).includes(slug);

/** Which pages are published, for menus and footers. */
export async function listLegalPages(client: ScreenbuffClient): Promise<LegalLink[]> {
  const { data, error } = await client
    .from("legal_pages")
    .select("slug, version, title")
    .order("version", { ascending: false });
  if (error) throw error;
  return LEGAL_SLUGS.flatMap((slug) => {
    // Newest first, so the first one found is the one people see.
    const page = data.find((row) => row.slug === slug);
    return page ? [{ slug, title: page.title }] : [];
  });
}

/** The newest version of a page, or null when there is none. */
export async function getLegalPage(
  client: ScreenbuffClient,
  slug: string,
): Promise<LegalPage | null> {
  if (!isLegalSlug(slug)) return null;
  const { data, error } = await client
    .from("legal_pages")
    .select("title, body")
    .eq("slug", slug)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

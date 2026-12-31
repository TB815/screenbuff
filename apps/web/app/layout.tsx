import { APP_NAME, APP_TAGLINE } from "@screenbuff/config";
// Plain design tokens (no React), so this server component can use them.
import { themes } from "@screenbuff/ui/tokens";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { loadLegalLinks, loadStaffOpenCount, loadUnreadCount, loadViewer } from "../lib/loaders";
import { pageRobots, siteUrl } from "../lib/seo";
import { SiteFooter } from "./components/SiteFooter";
import { TopNav } from "./components/TopNav";
import { bagelFatOne, figtree, gabarito, jetbrainsMono, newsreader } from "./fonts";
import { Providers } from "./providers";

export function generateMetadata(): Metadata {
  return {
    // Every address in the page tags (canonical links, preview images) is built from SITE_URL.
    metadataBase: new URL(siteUrl()),
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: APP_TAGLINE,
    // Not listed unless a page opts in. Public pages (profiles, titles, reviews, lists, the home
    // page, guidelines) set their own robots tag with previewMetadata() or pageRobots(); the rest
    // (search, sign-in, followers lists, settings...) stay out even when SITE_INDEXING is on.
    robots: pageRobots(true),
    openGraph: { type: "website", siteName: APP_NAME, title: APP_NAME, description: APP_TAGLINE },
    twitter: { card: "summary", title: APP_NAME, description: APP_TAGLINE },
  };
}

export const viewport: Viewport = {
  themeColor: themes.dark.bg,
  colorScheme: "dark",
};

const fontClasses = [bagelFatOne, gabarito, figtree, newsreader, jetbrainsMono]
  .map((font) => font.className)
  .join(" ");

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The nav bar only needs the username. If we can't check right now, show the signed-out bar
  // rather than failing every page; the page itself (Home, for one) says when it can't connect.
  const [viewer, legal] = await Promise.all([loadViewer().catch(() => null), loadLegalLinks()]);
  const [unread, moderation] = viewer?.username
    ? await Promise.all([loadUnreadCount(), loadStaffOpenCount()])
    : [null, null];
  return (
    <html lang="en" className={fontClasses}>
      <body style={{ margin: 0, minHeight: "100vh", backgroundColor: themes.dark.bg }}>
        <Providers>
          <TopNav username={viewer?.username ?? null} unread={unread} moderation={moderation} />
          {children}
          <SiteFooter legal={legal} />
        </Providers>
      </body>
    </html>
  );
}

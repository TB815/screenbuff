import { APP_NAME, APP_TAGLINE } from "@screenbuff/config";
// Plain design tokens (no React), so this server component can use them.
import { themes } from "@screenbuff/ui/tokens";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { loadStaffOpenCount, loadUnreadCount, loadViewer } from "../lib/loaders";
import { SiteFooter } from "./components/SiteFooter";
import { TopNav } from "./components/TopNav";
import { bagelFatOne, figtree, gabarito, jetbrainsMono, newsreader } from "./fonts";
import { Providers } from "./providers";

export function generateMetadata(): Metadata {
  return {
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: APP_TAGLINE,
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
  const viewer = await loadViewer().catch(() => null);
  const unread = viewer?.username ? await loadUnreadCount() : null;
  const moderation = viewer?.username ? await loadStaffOpenCount() : null;
  return (
    <html lang="en" className={fontClasses}>
      <body style={{ margin: 0, minHeight: "100vh", backgroundColor: themes.dark.bg }}>
        <Providers>
          <TopNav username={viewer?.username ?? null} unread={unread} moderation={moderation} />
          {children}
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}

import { APP_NAME, APP_TAGLINE } from "@screenbuff/config";
// Plain design tokens (no React), so this server component can use them.
import { themes } from "@screenbuff/ui/tokens";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fontClasses}>
      <body style={{ margin: 0, minHeight: "100vh", backgroundColor: themes.dark.bg }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

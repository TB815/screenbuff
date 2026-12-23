import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The shared packages ship TypeScript source, so Next.js compiles them too.
  transpilePackages: [
    "@screenbuff/analytics",
    "@screenbuff/catalog",
    "@screenbuff/config",
    "@screenbuff/db",
    "@screenbuff/importers",
    "@screenbuff/ui",
  ],
  // The shared UI is written for React Native; on the web, react-native-web stands in for it.
  turbopack: {
    resolveAlias: {
      "react-native": "react-native-web",
      // Icons come from lucide-react-native, which draws with react-native-svg. In a browser they
      // are plain SVG elements, so this stand-in replaces it (phones use the real one).
      "react-native-svg": "@screenbuff/ui/webSvg",
    },
  },
  env: { TAMAGUI_TARGET: "web" },
  // Posters, stills and headshots come straight from TMDB's image server. TMDB already sends
  // them at the size we ask for, so Vercel doesn't resize them: its free allowance for that runs
  // out, and then photos fail to load (402).
  images: {
    unoptimized: true,
    remotePatterns: [{ protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/**" }],
  },
  // The share-card fonts and emoji are read from disk (lib/cards/fonts.ts and emoji.ts), so copy
  // them into those functions.
  outputFileTracingIncludes: {
    "/card/**": [
      "./node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin{,-ext}-400-normal.woff",
      "./node_modules/@fontsource/gabarito/files/gabarito-latin{,-ext}-800-normal.woff",
      "./node_modules/@fontsource/figtree/files/figtree-latin{,-ext}-{500,700}-normal.woff",
      "./node_modules/@fontsource/newsreader/files/newsreader-latin{,-ext}-400-normal.woff",
      "./node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin{,-ext}-500-normal.woff",
      "./node_modules/@twemoji/svg/*.svg",
    ],
  },
  // resvg (share cards: SVG to PNG) is a compiled add-on, so it's loaded from node_modules
  // rather than bundled.
  serverExternalPackages: ["@resvg/resvg-js"],
  // Supabase sends people back to 127.0.0.1:3000 locally, so dev tools must work there too.
  allowedDevOrigins: ["127.0.0.1"],
  // No other site may show Screenbuff inside a frame. Otherwise a page could lay a hidden copy of
  // Screenbuff over its own buttons and trick a signed-in person into clicking Follow or Delete.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      // Not /app-check: a header set here silently replaces a route's own, and that page has a
      // stricter policy (which also forbids framing). See app/app-check/route.ts.
      {
        source: "/((?!app-check$).*)",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }],
      },
      // The sitemap files and their list are read from the database when asked for (never at
      // build time), so let Vercel and crawlers keep a copy. The files get 10 minutes, not an
      // hour: Next's sitemap.ts can't change its headers per response, and when the database
      // blips it answers with an empty file (see safeSitemapEntries), which then only lingers
      // for 10 minutes. The list below is a route handler whose fallback is still useful, so it
      // keeps the hour.
      {
        source: "/sitemap/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=600, s-maxage=600" }],
      },
      {
        source: "/sitemap-index.xml",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=3600" }],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: "screenbuff",
  project: "screenbuff-web",
  // Lets the build upload source maps so error reports show readable code. It is a secret set
  // in the build environment (never committed); without it the upload is simply skipped.
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  // Quiet build output, except in CI.
  silent: !process.env.CI,
  // Don't send Sentry usage statistics from the build.
  telemetry: false,
});

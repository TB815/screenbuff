import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The shared packages ship TypeScript source, so Next.js compiles them too.
  transpilePackages: ["@screenbuff/config", "@screenbuff/db", "@screenbuff/ui"],
  // The shared UI is written for React Native; on the web, react-native-web stands in for it.
  turbopack: {
    resolveAlias: { "react-native": "react-native-web" },
  },
  env: { TAMAGUI_TARGET: "web" },
  // Supabase sends people back to 127.0.0.1:3000 locally, so dev tools must work there too.
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;

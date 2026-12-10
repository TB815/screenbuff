// The brand file on its own: the config loader runs this file in Node, which can load a
// single TypeScript file but not the whole package.
import { APP_NAME } from "@screenbuff/config/brand";
import { themes } from "@screenbuff/ui/tokens";
import type { ExpoConfig } from "expo/config";

// The display name comes from APP_NAME, so a rename is a one-line change in @screenbuff/config.
// The slug, scheme and app ids are permanent identifiers (store listings and EAS hang off them),
// so they stay fixed even if the display name changes.
const config: ExpoConfig = {
  name: APP_NAME,
  slug: "screenbuff",
  // The Expo organization, so the app belongs to the business rather than a personal account.
  owner: "screenbuff",
  scheme: "screenbuff",
  version: "0.0.0",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  backgroundColor: themes.dark.bg,
  ios: {
    bundleIdentifier: "app.screenbuff",
    supportsTablet: true,
  },
  android: {
    package: "app.screenbuff",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sharing",
    "expo-font",
    ["expo-splash-screen", { backgroundColor: themes.dark.bg }],
    // Uploads source maps when the app is built, if SENTRY_AUTH_TOKEN is set in the build
    // environment (never committed); without it the upload is skipped.
    [
      "@sentry/react-native/expo",
      { url: "https://sentry.io/", organization: "screenbuff", project: "screenbuff-mobile" },
    ],
  ],
  extra: {
    eas: { projectId: "567c899e-0079-4759-b2fc-aac36b2617fe" },
  },
};

export default config;

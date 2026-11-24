// Metro bundles the app. Expo's defaults already understand this pnpm monorepo; the one
// addition makes sure there is exactly one copy of React, React Native and Tamagui in the app.
// The shared packages (packages/ui) have their own dev copies for their tests, and a second
// React in the bundle would crash the app.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(__dirname);

const singletons = ["react", "react-dom", "react-native", "react-native-web", "tamagui"];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const name = singletons.find((pkg) => moduleName === pkg || moduleName.startsWith(`${pkg}/`));
  if (name) {
    // Resolve as if the import came from this app, so every package gets the app's copy.
    return context.resolveRequest(
      { ...context, originModulePath: path.join(__dirname, "package.json") },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;

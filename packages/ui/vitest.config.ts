import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "react-native": "react-native-web",
      // On the web the icon library draws plain SVG elements (see src/webSvg.tsx).
      "react-native-svg": fileURLToPath(new URL("./src/webSvg.tsx", import.meta.url)),
    },
  },
  test: {
    // The icon library imports "react-native-svg" itself. Inlining it lets the alias above apply
    // to that import too.
    server: { deps: { inline: [/lucide-react-native/] } },
  },
});

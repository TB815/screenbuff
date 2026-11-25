import { IconButton } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { XStack } from "tamagui";
import { useAuth } from "../lib/auth";

/**
 * The bar above a title or person screen (ui_kits/mobile/Shell.jsx TopBar): a Back button.
 * Opened from a link with nothing behind it, Back goes to Home (or the start screen when
 * signed out).
 */
export function TopBar() {
  const router = useRouter();
  const { state } = useAuth();
  const signedIn = state.status === "ready" && state.signedIn;
  return (
    <XStack alignItems="center" minHeight={48} paddingLeft={6} paddingRight={16}>
      <IconButton
        icon="chevron-left"
        label="Back"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace(signedIn ? "/home" : "/");
        }}
      />
    </XStack>
  );
}

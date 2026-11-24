import { BagelFatOne_400Regular } from "@expo-google-fonts/bagel-fat-one/400Regular";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Gabarito_700Bold } from "@expo-google-fonts/gabarito/700Bold";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono/400Regular";
import { Newsreader_400Regular } from "@expo-google-fonts/newsreader/400Regular";
import { routeFor } from "@screenbuff/db";
import { Body, Button, fontFamilies, Heading, UIProvider } from "@screenbuff/ui";
import { themes } from "@screenbuff/ui/tokens";
import { useFonts } from "expo-font";
import { Stack, usePathname, useRouter, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { YStack } from "tamagui";
import { AuthProvider, useAuth } from "../lib/auth";

// Keep the splash screen up until the fonts are in and we know which screen to show.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Registered under the exact names the shared components ask for (fontFamilies).
  // Headings only use Gabarito in bold, so that is the Gabarito file we load.
  const [fontsLoaded, fontError] = useFonts({
    [fontFamilies.fat]: BagelFatOne_400Regular,
    [fontFamilies.display]: Gabarito_700Bold,
    [fontFamilies.ui]: Figtree_400Regular,
    [fontFamilies.review]: Newsreader_400Regular,
    [fontFamilies.mono]: JetBrainsMono_400Regular,
  });

  return (
    <UIProvider>
      <AuthProvider>
        <StatusBar style="light" />
        {/* If a font fails to load, carry on with the system font rather than a stuck splash. */}
        <Gate fontsReady={fontsLoaded || fontError !== null} />
      </AuthProvider>
    </UIProvider>
  );
}

/** Sends people to the right screen, by the same rules as the web app (routeFor). */
function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { state, refreshProfile } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const target =
    state.status === "ready"
      ? routeFor({ signedIn: state.signedIn, hasUsername: state.username !== null }, pathname)
      : null;

  useEffect(() => {
    if (target) router.replace(target as Href);
  }, [target, router]);

  const settled = fontsReady && state.status !== "loading" && target === null;
  useEffect(() => {
    if (settled) void SplashScreen.hideAsync();
  }, [settled]);

  return (
    <>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: themes.dark.bg } }}
      />
      {state.status === "offline" ? <Offline onRetry={() => void refreshProfile()} /> : null}
    </>
  );
}

function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <YStack
      role="alert"
      style={StyleSheet.absoluteFill}
      backgroundColor="$bg"
      alignItems="center"
      justifyContent="center"
      padding={16}
      gap={20}
    >
      <YStack width="100%" maxWidth={400} gap={20}>
        <Heading>We can&apos;t connect right now</Heading>
        <Body color="$textSoft">Check your connection, then try again.</Body>
        <Button label="Try again" onPress={onRetry} />
      </YStack>
    </YStack>
  );
}

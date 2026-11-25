import { BagelFatOne_400Regular } from "@expo-google-fonts/bagel-fat-one/400Regular";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Gabarito_700Bold } from "@expo-google-fonts/gabarito/700Bold";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono/400Regular";
import { Newsreader_400Regular } from "@expo-google-fonts/newsreader/400Regular";
import { Body, Button, fontFamilies, Heading, nativeFontFaces, UIProvider } from "@screenbuff/ui";
import { themes } from "@screenbuff/ui/tokens";
import * as Sentry from "@sentry/react-native";
import { useFonts } from "expo-font";
import { Stack, usePathname, useRouter, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { YStack } from "tamagui";
import { AuthProvider, useAuth } from "../lib/auth";
import { appRouteFor } from "../lib/gate";
import { startTelemetry } from "../lib/telemetry";

// Before anything else runs, so early errors are caught. Does nothing without keys.
startTelemetry();

// Keep the splash screen up until the fonts are in and we know which screen to show.
void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  // Registered under the exact names the shared components ask for: one name per weight
  // (nativeFontFaces), so each weight uses its real font file.
  const [fontsLoaded, fontError] = useFonts({
    [fontFamilies.fat]: BagelFatOne_400Regular,
    [nativeFontFaces.display[700]]: Gabarito_700Bold,
    [nativeFontFaces.ui[400]]: Figtree_400Regular,
    [nativeFontFaces.ui[500]]: Figtree_500Medium,
    [nativeFontFaces.ui[600]]: Figtree_600SemiBold,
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

/** Sends people to the right screen, by the same rules as the web app (see lib/gate.ts). */
function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { state, refreshProfile } = useAuth();
  const [retrying, setRetrying] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const target =
    state.status === "ready"
      ? appRouteFor(
          {
            signedIn: state.signedIn,
            hasUsername: state.username !== null,
            // Task 13 wires the real profiles.onboarded_at value once the setup screens exist.
            hasOnboarded: true,
          },
          pathname,
        )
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
      {/* Stays up while "Try again" is loading, so the screen behind doesn't flash. */}
      {state.status === "offline" || (retrying && state.status === "loading") ? (
        <Offline
          retrying={retrying}
          onRetry={() => {
            setRetrying(true);
            void refreshProfile().finally(() => setRetrying(false));
          }}
        />
      ) : null}
    </>
  );
}

function Offline({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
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
        <Button label="Try again" loading={retrying} onPress={onRetry} />
      </YStack>
    </YStack>
  );
}

// Reports crashes in the app's screens to Sentry.
export default Sentry.wrap(RootLayout);

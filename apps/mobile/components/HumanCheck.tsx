import { Body, SheetHeader } from "@screenbuff/ui";
import { radius, themes } from "@screenbuff/ui/tokens";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AccessibilityInfo, AppState, type HostInstance, Modal, StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
import { type TamaguiTextElement, View } from "tamagui";
import {
  mayLoad,
  parseCheckMessage,
  type CheckState,
  type HumanCheckFlow,
} from "../lib/human-check";

// Room for Cloudflare's widget (65 pixels, or 140 for the narrow one) with the page's words and its
// "Try again" button.
const PAGE_HEIGHT = 260;
// How much of the page lies behind the header while nobody needs to see it.
const TUCKED = 44;

/**
 * The bot check before a sign-in code is sent. Most people see a small bar for a moment; it grows into
 * a sheet only when the page says there is something to do. lib/human-check.ts has the rules.
 *
 * Phones may pause a page that isn't on screen, and moving a WebView to another place starts it over.
 * So the page is on screen at its full size from the start, with its top behind the bar's header and
 * the rest cut off, and the bar and the sheet are one window that only changes height.
 */
export function HumanCheck({ check, page }: { check: HumanCheckFlow; page: string }) {
  const state = useSyncExternalStore(check.subscribe, check.get);

  useEffect(() => {
    // "inactive" (a notification, the app switcher) doesn't pause anything, so it isn't "away".
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "background") check.away();
      else if (next === "active") check.back();
    });
    return () => {
      appState.remove();
      check.close();
    };
  }, [check]);

  if (state.status === "idle") return null;
  return (
    // onRequestClose is Android's back button.
    <Modal transparent animationType="none" visible onRequestClose={check.close}>
      <CheckSheet state={state} check={check} page={page} />
    </Modal>
  );
}

function CheckSheet({
  state: { status, run },
  check,
  page,
}: {
  state: Exclude<CheckState, { status: "idle" }>;
  check: HumanCheckFlow;
  page: string;
}) {
  const asking = status === "asking";
  const heading = useRef<TamaguiTextElement>(null);

  // The window opening moves a screen reader into it. Growing into a sheet doesn't, so do it here.
  useEffect(() => {
    if (!asking || !heading.current) return;
    AccessibilityInfo.sendAccessibilityEvent(heading.current as unknown as HostInstance, "focus");
  }, [asking]);

  const title = asking ? "Check you're human" : "Checking you're human…";
  const broke = () => check.broke(run);

  return (
    <View flex={1} justifyContent="flex-end">
      <View
        testID="sheet-backdrop"
        position="absolute"
        top={0}
        left={0}
        right={0}
        bottom={0}
        backgroundColor={asking ? "$scrim" : "transparent"}
        onPress={asking ? check.close : undefined}
      />
      <View
        role="dialog"
        aria-label={title}
        aria-modal
        onAccessibilityEscape={check.close}
        maxHeight="92%"
        overflow="hidden"
        backgroundColor="$surface1"
        borderTopLeftRadius={radius.xl}
        borderTopRightRadius={radius.xl}
        // Room for the home indicator, as in Sheet.
        paddingBottom={32}
      >
        <View zIndex={1} backgroundColor="$surface1" paddingTop={8} paddingHorizontal={16}>
          <SheetHeader title={title} onClose={check.close} titleRef={heading} />
          {asking ? (
            <Body role="status" color="$textSoft" paddingBottom={12}>
              Finish the check below and we&apos;ll send your code.
            </Body>
          ) : null}
        </View>
        <View
          height={asking ? PAGE_HEIGHT : TUCKED}
          marginTop={asking ? 0 : -TUCKED}
          overflow="hidden"
          accessibilityElementsHidden={!asking}
          importantForAccessibility={asking ? "auto" : "no-hide-descendants"}
          pointerEvents={asking ? "auto" : "none"}
        >
          <WebView
            key={run}
            source={{ uri: page }}
            containerStyle={styles.page}
            style={styles.background}
            onMessage={({ nativeEvent }) => {
              const message = parseCheckMessage(nativeEvent.data, nativeEvent.url, page);
              if (message) check.message(run, message);
            }}
            onError={broke}
            onHttpError={broke}
            onRenderProcessGone={broke}
            onContentProcessDidTerminate={broke}
            // Instead of the library's own error page, which shows technical details.
            renderError={() => <View flex={1} backgroundColor="$bg" />}
            // An address outside this list would be handed to the phone's browser. So everything is on
            // it, and the next line refuses whatever the check doesn't need.
            originWhitelist={ANY}
            onShouldStartLoadWithRequest={(request) => mayLoad(request, page)}
            // New windows: having this handler stops them from loading, and it does nothing with them.
            // (Switching support for them off would let a frame replace our page instead.)
            onOpenWindow={ignore}
            javaScriptCanOpenWindowsAutomatically={false}
            // Cloudflare's guide for apps asks for these three.
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            sharedCookiesEnabled={false}
            allowFileAccess={false}
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            mixedContentMode="never"
            saveFormDataDisabled
            geolocationEnabled={false}
            mediaCapturePermissionGrantType="deny"
            allowsLinkPreview={false}
            webviewDebuggingEnabled={false}
            setBuiltInZoomControls={false}
          />
        </View>
      </View>
    </View>
  );
}

const ANY = ["*"];
const ignore = () => {};

const styles = StyleSheet.create({
  page: { flex: 0, height: PAGE_HEIGHT },
  background: { backgroundColor: themes.dark.bg },
});

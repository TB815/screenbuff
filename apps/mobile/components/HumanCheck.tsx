import { Body, SheetHeader } from "@screenbuff/ui";
import { radius, themes } from "@screenbuff/ui/tokens";
import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  AppState,
  type HostInstance,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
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
  const loaded = ({ nativeEvent }: { nativeEvent: { url: string } }) => {
    if (nativeEvent.url === page) check.loaded(run);
  };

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
        backgroundColor="$surface1"
        borderTopLeftRadius={radius.xl}
        borderTopRightRadius={radius.xl}
        // Room for the home indicator. This, the shadow and the small line on top are as in Sheet.
        paddingBottom={32}
        shadowColor="#000"
        shadowOpacity={asking ? 0.4 : 0}
        shadowRadius={32}
        shadowOffset={{ width: 0, height: -8 }}
        style={{ elevation: asking ? 24 : 0 }}
      >
        <View
          zIndex={1}
          backgroundColor="$surface1"
          borderTopLeftRadius={radius.xl}
          borderTopRightRadius={radius.xl}
          paddingTop={8}
          paddingHorizontal={16}
        >
          {asking ? (
            <View
              width={36}
              height={4}
              borderRadius={2}
              backgroundColor="$borderStrong"
              alignSelf="center"
              marginBottom={8}
            />
          ) : null}
          <SheetHeader title={title} onClose={check.close} titleRef={heading} />
        </View>
        <ScrollView
          style={asking ? null : styles.tucked}
          keyboardShouldPersistTaps="handled"
          accessibilityElementsHidden={!asking}
          importantForAccessibility={asking ? "auto" : "no-hide-descendants"}
          pointerEvents={asking ? "auto" : "none"}
        >
          {/* Always here, so the page keeps its place in the list and isn't started over. */}
          <View collapsable={false} paddingHorizontal={16}>
            {asking ? (
              <Body role="status" color="$textSoft" paddingBottom={12}>
                Finish the check below and we&apos;ll send your code.
              </Body>
            ) : null}
          </View>
          <WebView
            key={run}
            source={{ uri: page }}
            containerStyle={styles.page}
            style={styles.background}
            onMessage={({ nativeEvent }) => {
              const message = parseCheckMessage(nativeEvent.data, nativeEvent.url, page);
              if (message) check.message(run, message);
            }}
            // Android says so when the page has arrived; an iPhone already before a redirect, so there
            // only a finished page counts.
            onLoadStart={Platform.OS === "android" ? loaded : undefined}
            onLoad={loaded}
            onError={broke}
            onHttpError={broke}
            onRenderProcessGone={broke}
            onContentProcessDidTerminate={broke}
            // Instead of the library's own error page, which shows technical details.
            renderError={() => <View flex={1} backgroundColor="$bg" />}
            // An address outside this list would be handed to the phone's browser. So everything is on
            // it, and the next line refuses whatever the check doesn't need.
            originWhitelist={ANY}
            onShouldStartLoadWithRequest={(request) => {
              if (mayLoad(request, page)) return true;
              check.refused(run, request.isTopFrame);
              return false;
            }}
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
            // Lets a swipe on the page scroll the sheet when large text makes it too tall.
            bounces={false}
          />
        </ScrollView>
      </View>
    </View>
  );
}

const ANY = ["*"];
const ignore = () => {};

const styles = StyleSheet.create({
  tucked: { flexGrow: 0, flexShrink: 0, height: TUCKED, marginTop: -TUCKED },
  page: { flex: 0, height: PAGE_HEIGHT },
  background: { backgroundColor: themes.dark.bg },
});

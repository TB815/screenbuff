import {
  fontFamilies,
  fontSize,
  fontWeight,
  Icon,
  layout,
  textLineHeight,
  type IconName,
} from "@screenbuff/ui";
import { themes } from "@screenbuff/ui/tokens";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { Button as TamaguiButton, Text, XStack } from "tamagui";

// The tabs, left to right (ui_kits/mobile/Shell.jsx TabBar). Log and Watchlist come later.
const TABS: { name: string; icon: IconName; label: string }[] = [
  { name: "home", icon: "house", label: "Home" },
  { name: "search", icon: "search", label: "Search" },
  { name: "profile", icon: "user", label: "Profile" },
];

/** The bar along the bottom: an icon over a label; the current tab is in the accent color. */
function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <XStack
      role="tablist"
      paddingTop={8}
      paddingHorizontal={8}
      paddingBottom={Math.max(insets.bottom, 8)}
      backgroundColor="$surface1"
      borderTopWidth={1}
      borderTopColor="$border"
    >
      {state.routes.map((route, index) => {
        const tab = TABS.find((t) => t.name === route.name);
        if (!tab) return null;
        const focused = index === state.index;
        const color = focused ? "$accent" : "$textMuted";
        return (
          <TamaguiButton
            key={route.key}
            role="tab"
            aria-selected={focused}
            aria-label={tab.label}
            testID={`tab-${tab.name}`}
            onPress={() => {
              const event = emitter.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            flex={1}
            minHeight={layout.tapMin}
            flexDirection="column"
            alignItems="center"
            gap={4}
            paddingTop={6}
            paddingHorizontal={0}
            borderWidth={0}
            backgroundColor="transparent"
          >
            <Icon name={tab.icon} size={22} color={color} />
            <Text
              color={color}
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.caption}
              lineHeight={textLineHeight(14)}
              fontWeight={fontWeight.semibold}
            >
              {tab.label}
            </Text>
          </TamaguiButton>
        );
      })}
    </XStack>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: themes.dark.bg } }}
      tabBar={(props) => <TabBar {...props} />}
    >
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.label }} />
      ))}
    </Tabs>
  );
}

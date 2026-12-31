import { useRouter, type Href } from "expo-router";
import { Linking } from "react-native";

/** Opens one of our own paths as a screen, and a web or email address outside the app. */
export function useOpenLink(): (href: string) => void {
  const router = useRouter();
  return (href) => {
    if (href.startsWith("/")) router.push(href as Href);
    else Linking.openURL(href).catch(() => undefined);
  };
}

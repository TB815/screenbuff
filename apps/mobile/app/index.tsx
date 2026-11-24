import { APP_TAGLINE } from "@screenbuff/config";
import { Body, Button, Wordmark } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { Page } from "../components/Page";

// Signed-in people never stay here: the gate in _layout.tsx sends them on.
export default function Landing() {
  const router = useRouter();
  return (
    <Page>
      <Wordmark size={64} />
      <Body fontSize={18} color="$textSoft">
        {APP_TAGLINE}
      </Body>
      <Button label="Get started" onPress={() => router.push("/sign-in")} />
    </Page>
  );
}

import { tabFrom } from "@screenbuff/db";
import { useLocalSearchParams } from "expo-router";
import { ProfileView } from "../../../components/ProfileView";
import { Scroller } from "../../../components/Scroller";
import { TopBar } from "../../../components/TopBar";
import { useAuth } from "../../../lib/auth";

// screenbuff://u/{username}, the same link as the website's /u/{username} (?tab=lists and so on
// open that tab).
export default function UserProfile() {
  const { username, tab } = useLocalSearchParams<{ username: string; tab?: string }>();
  const { state } = useAuth();
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <ProfileView
        username={typeof username === "string" ? username : ""}
        viewerId={state.status === "ready" ? state.userId : null}
        initialTab={tabFrom(tab)}
      />
    </Scroller>
  );
}

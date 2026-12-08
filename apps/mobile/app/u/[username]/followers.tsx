import { useLocalSearchParams } from "expo-router";
import { PeopleScreen } from "../../../components/PeopleScreen";

export default function FollowersRoute() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <PeopleScreen username={username} kind="followers" />;
}

import { useLocalSearchParams } from "expo-router";
import { PeopleScreen } from "../../../components/PeopleScreen";

export default function FollowingRoute() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <PeopleScreen username={username} kind="following" />;
}

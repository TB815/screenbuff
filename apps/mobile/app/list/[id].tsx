import { useLocalSearchParams } from "expo-router";
import { ListScreen } from "../../components/list/ListScreen";

// screenbuff://list/{id} or /list/{id}-{slug}, the same links as the website's.
export default function ListRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ListScreen param={id} />;
}

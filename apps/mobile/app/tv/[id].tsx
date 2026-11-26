import { useLocalSearchParams } from "expo-router";
import { TitleScreen } from "../../components/TitleScreen";

// screenbuff://tv/{tmdbId}-{slug}, the same link as the website's /tv/{tmdbId}-{slug}.
export default function ShowScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TitleScreen mediaType="tv" param={id} />;
}

import { useLocalSearchParams } from "expo-router";
import { TitleScreen } from "../../components/TitleScreen";

// screenbuff://movie/{tmdbId}-{slug}, the same link as the website's /movie/{tmdbId}-{slug}.
export default function MovieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TitleScreen mediaType="movie" param={id} />;
}

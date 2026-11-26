import { useLocalSearchParams } from "expo-router";
import { Top5Screen } from "../../components/Top5Screen";

/**
 * /top5/{tmdbId}-{slug}: your Top 5 for a show, opened from its screen. The link segment is the
 * same as the show's own (/tv/{tmdbId}-{slug}), so it loads the show the same way.
 */
export default function Top5Route() {
  const { titleId } = useLocalSearchParams<{ titleId: string }>();
  return <Top5Screen param={titleId} />;
}

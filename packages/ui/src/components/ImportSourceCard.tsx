import { YStack } from "tamagui";
import { fontSize, fontWeight, radius } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";

/** Where an import file can come from. Declared here so this package needs no importer code. */
export type ImportSourceName = "letterboxd" | "imdb" | "trakt" | "serializd";

export interface ImportSourceCardProps {
  source: ImportSourceName;
  /** Opens the file picker. Without it there is no button. */
  onChoose?: () => void;
  /** Shows "Coming soon" in place of the how-to text and the button. */
  comingSoon?: boolean;
}

const sources: Record<ImportSourceName, { name: string; howTo: string }> = {
  letterboxd: {
    name: "Letterboxd",
    howTo:
      "On letterboxd.com, open Settings → Data → Export your data. You'll get a .zip file. Choose it here.",
  },
  imdb: {
    name: "IMDb",
    howTo:
      "On imdb.com, open Your ratings, then the ⋯ menu → Export. You'll get a .csv file. Your watchlist exports the same way.",
  },
  trakt: {
    name: "Trakt",
    howTo:
      "On trakt.tv, open Settings → Data and export your data. You'll get a .zip file. Choose it here.",
  },
  serializd: { name: "Serializd", howTo: "Coming soon" },
};

/** One place you can bring your history from: its name, how to get your file, and a Choose file button. */
export function ImportSourceCard({ source, onChoose, comingSoon = false }: ImportSourceCardProps) {
  const soon = comingSoon || source === "serializd";
  const { name, howTo } = sources[source];
  return (
    <YStack gap={12} padding={16} borderRadius={radius.lg} backgroundColor="$surface1">
      <Body fontSize={fontSize.subheading} fontWeight={fontWeight.bold}>
        {name}
      </Body>
      <Body color="$textMuted" fontSize={fontSize.bodySm}>
        {soon ? "Coming soon" : howTo}
      </Body>
      {soon || !onChoose ? null : (
        <Button label="Choose file" variant="secondary" onPress={onChoose} />
      )}
    </YStack>
  );
}

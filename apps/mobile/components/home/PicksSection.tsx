import { PickRow, TextLink } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { YStack } from "tamagui";
import { ErrorText } from "../ErrorText";
import { usePicks } from "./usePicks";

const INTRO = "Rate a few titles you've watched to make these picks personal.";

/** Home's picks row: "Picked for you", or "Popular right now" until there are personal picks. */
export function PicksSection() {
  const router = useRouter();
  const { result, row, picks, error, cardProps } = usePicks("home");
  // Couldn't load, or nothing to show: the row just isn't there.
  if (!result || (picks.length === 0 && !error)) return null;

  const personal = row === "safe";
  return (
    <YStack gap={8} role="region" aria-label={personal ? "Picked for you" : "Popular right now"}>
      <ErrorText>{error}</ErrorText>
      <PickRow
        heading={personal ? "Picked for you" : "Popular right now"}
        intro={personal ? undefined : INTRO}
        items={picks.map(cardProps)}
        footer={
          personal ? (
            <TextLink
              href="/for-you"
              onPress={() => router.push("/for-you")}
              color="$accent"
              paddingVertical={8}
            >
              Want something bolder?
            </TextLink>
          ) : undefined
        }
      />
    </YStack>
  );
}

import { View, XStack, YStack } from "tamagui";
import { fontWeight } from "../tokens";
import { Body } from "./Body";
import { Icon } from "./Icon";

const PERKS = [
  {
    icon: "heart",
    name: "A Supporter badge",
    detail: "A heart next to your name on your profile, reviews, comments and ideas.",
  },
  {
    icon: "star",
    name: "More stats",
    detail:
      "Your favorite decades, countries and languages, your rewatches, and how your ratings compare with everyone's.",
  },
  {
    icon: "ticket",
    name: "Early access",
    detail: "Choose to try new features early, as they're ready.",
  },
] as const;

/** What supporters get, and the promise that goes with it. */
export function SupporterPerks() {
  return (
    <YStack gap={20}>
      <YStack role="list" aria-label="What supporters get" gap={16}>
        {PERKS.map((perk) => (
          <XStack key={perk.name} role="listitem" alignItems="flex-start" gap={12}>
            <View paddingTop={2}>
              <Icon name={perk.icon} size={18} color="$accent" />
            </View>
            <YStack flex={1} minWidth={0} gap={2}>
              <Body fontWeight={fontWeight.semibold}>{perk.name}</Body>
              <Body color="$textSoft">{perk.detail}</Body>
            </YStack>
          </XStack>
        ))}
      </YStack>
      <Body fontWeight={fontWeight.semibold}>No ads, ever.</Body>
    </YStack>
  );
}

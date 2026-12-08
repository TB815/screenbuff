import { bellBadge, bellLabel } from "@screenbuff/db";
import { Body, Icon, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { Button as TamaguiButton, YStack } from "tamagui";

/** The notifications bell, with how many are unread (no number when there are none, or we can't tell). */
export function Bell({ unread }: { unread: number | null }) {
  const router = useRouter();
  const badge = bellBadge(unread);
  return (
    <TamaguiButton
      role="button"
      aria-label={bellLabel(unread)}
      onPress={() => router.push("/notifications")}
      width={44}
      height={44}
      flexShrink={0}
      paddingHorizontal={0}
      alignItems="center"
      justifyContent="center"
      borderWidth={0}
      backgroundColor="transparent"
    >
      <Icon name="bell" size={22} color="$textMuted" />
      {badge ? (
        <YStack
          aria-hidden
          position="absolute"
          top={2}
          right={0}
          minWidth={20}
          height={20}
          paddingHorizontal={5}
          borderRadius={999}
          alignItems="center"
          justifyContent="center"
          backgroundColor="$accent"
        >
          <Body color="$onAccent" fontSize={12} lineHeight={textLineHeight(16)} fontWeight="700">
            {badge}
          </Body>
        </YStack>
      ) : null}
    </TamaguiButton>
  );
}

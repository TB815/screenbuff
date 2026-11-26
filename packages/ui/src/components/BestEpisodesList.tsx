import { Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, radius } from "../tokens";
import { Body } from "./Body";
import { RankNumeral } from "./RankNumeral";

export interface BestEpisodesListProps {
  show: string;
  /** How many Top 5s were counted. */
  total: number;
  /** Each `share` is a percent, 0 to 100. */
  episodes: { title: string; code: string; share: number }[];
}

/** The fan-ranked "Best Episodes" list for a show page: everyone's Top 5s added up, with a share bar per episode. */
export function BestEpisodesList({ show, total, episodes }: BestEpisodesListProps) {
  return (
    <YStack
      role="region"
      aria-label={`Best episodes, ${show}`}
      gap={12}
      padding={16}
      borderRadius={radius.lg}
      backgroundColor="$surface1"
    >
      <YStack>
        <Text
          role="heading"
          color="$text"
          fontFamily={fontFamilies.display}
          fontWeight={fontWeight.bold}
          fontSize={fontSize.heading}
          lineHeight={textLineHeight(23)}
        >
          Fans ranked these the best
        </Text>
        {total > 0 ? (
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.bodySm}
            lineHeight={textLineHeight(18)}
            marginTop={2}
          >
            {`${show} · from ${total.toLocaleString("en-US")} Top 5s`}
          </Text>
        ) : null}
      </YStack>
      {total === 0 ? (
        <Body color="$textMuted">No Top 5s yet. Be the first to pick.</Body>
      ) : (
        episodes.slice(0, 5).map((ep, i) => {
          const share = Number.isFinite(ep.share)
            ? Math.round(Math.max(0, Math.min(100, ep.share)))
            : 0;
          return (
            <XStack key={`${ep.code}-${ep.title}`} gap={14} alignItems="center">
              <RankNumeral rank={i + 1} />
              <YStack flex={1} minWidth={0} gap={6}>
                <XStack alignItems="baseline" gap={8}>
                  <Text
                    flex={1}
                    color="$text"
                    fontFamily={fontFamilies.ui}
                    fontSize={fontSize.body}
                    lineHeight={textLineHeight(20)}
                    fontWeight={fontWeight.semibold}
                  >
                    {ep.title}
                  </Text>
                  <Text
                    color="$textMuted"
                    fontFamily={fontFamilies.mono}
                    fontSize={11}
                    lineHeight={textLineHeight(14)}
                  >
                    {ep.code}
                  </Text>
                </XStack>
                <XStack alignItems="center" gap={8}>
                  <View
                    flex={1}
                    height={6}
                    borderRadius={3}
                    backgroundColor="$surface3"
                    overflow="hidden"
                  >
                    <View
                      width={`${share}%`}
                      height={6}
                      borderRadius={3}
                      backgroundColor={i === 0 ? "$sticker" : "$accent"}
                    />
                  </View>
                  <Text
                    color="$textMuted"
                    fontFamily={fontFamilies.ui}
                    fontSize={fontSize.caption}
                    lineHeight={textLineHeight(16)}
                    fontWeight={fontWeight.medium}
                  >
                    {`in ${share}% of Top 5s`}
                  </Text>
                </XStack>
              </YStack>
            </XStack>
          );
        })
      )}
      {total > 0 ? (
        <View
          aria-hidden
          position="absolute"
          top={-10}
          right={14}
          paddingVertical={5}
          paddingHorizontal={9}
          borderRadius={radius.pill}
          backgroundColor="$sticker"
          transform={[{ rotate: "5deg" }]}
        >
          <Text
            color="$onSticker"
            fontFamily={fontFamilies.ui}
            fontSize={11}
            lineHeight={textLineHeight(14)}
            fontWeight={fontWeight.bold}
          >
            fan-ranked
          </Text>
        </View>
      ) : null}
    </YStack>
  );
}

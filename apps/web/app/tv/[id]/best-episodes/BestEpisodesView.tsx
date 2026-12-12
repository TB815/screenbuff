"use client";

import { APP_NAME } from "@screenbuff/config";
import { Body, Button, Heading, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { XStack, YStack } from "tamagui";
import { rowDetail, type RankedEpisode } from "../../../../lib/best-episodes";
import { Content } from "../../../components/Content";
import { TextLink } from "../../../components/TextLink";

/** The fan-ranked best episodes of one show, or a gentle note until enough people have picked. */
export function BestEpisodesView({
  show,
  showPath,
  heading,
  total,
  episodes,
  signedIn = false,
}: {
  show: string;
  showPath: string;
  /** "The 5 best episodes of Harbor Lights, ranked by fans", or the plain version with no ranking yet. */
  heading: string;
  /** How many Top 5s were counted. */
  total: number;
  /** Null until there are enough Top 5s to rank. */
  episodes: RankedEpisode[] | null;
  /** A signed-in viewer picks on the show's page; a visitor is asked to join first. */
  signedIn?: boolean;
}) {
  const router = useRouter();
  return (
    <Content>
      <YStack gap={24} maxWidth={720}>
        <YStack gap={8}>
          <Heading render="h1" fontSize={44} lineHeight={textLineHeight(48)} letterSpacing={-1.3}>
            {heading}
          </Heading>
          <Body color="$textMuted">
            <TextLink href={showPath} color="$textMuted">
              {show}
            </TextLink>
          </Body>
        </YStack>

        {episodes === null ? (
          <Body color="$textSoft">Not enough fan picks yet. Be one of the first.</Body>
        ) : (
          <>
            <Body color="$textMuted">{`From ${total.toLocaleString("en-US")} fans' Top 5s`}</Body>
            <ol
              aria-label={`Best episodes of ${show}`}
              style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}
            >
              {episodes.map((ep, i) => (
                <li key={`${ep.code}-${ep.name}`}>
                  <XStack gap={14} alignItems="baseline">
                    <Heading fontSize={28} lineHeight={textLineHeight(32)} color="$textMuted">
                      {String(i + 1)}
                    </Heading>
                    <YStack flex={1} minWidth={0} gap={2}>
                      <Body fontWeight="600">{`${ep.code} ${ep.name}`}</Body>
                      <Body color="$textMuted">{rowDetail(ep, total)}</Body>
                    </YStack>
                  </XStack>
                </li>
              ))}
            </ol>
          </>
        )}

        <YStack gap={6}>
          <Heading render="h2" fontSize={20} lineHeight={textLineHeight(24)}>
            How this works
          </Heading>
          <Body color="$textMuted">
            Every fan can pick their Top 5 episodes of a show. A first-place pick earns 5 points,
            second place 4, and so on down to 1. Episodes are ranked by their points added up.
          </Body>
        </YStack>

        <XStack>
          <Button
            label={signedIn ? "Pick your Top 5" : `Join ${APP_NAME} and pick your Top 5`}
            onPress={() => router.push(signedIn ? showPath : "/sign-in")}
          />
        </XStack>
      </YStack>
    </Content>
  );
}

import { Text, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { JustWatchCredit } from "./JustWatchCredit";

export interface WhereToWatchProps {
  /** Your own services streaming it, in display order. */
  mine: string[];
  /** Other services streaming it. */
  streaming: string[];
  /** Services renting or selling it. */
  rentOrBuy: string[];
}

/**
 * "Where to watch" on a title page: labels only, never links to the services. JustWatch's credit
 * always shows underneath (TMDB requires it wherever its JustWatch data appears).
 */
export function WhereToWatch({ mine, streaming, rentOrBuy }: WhereToWatchProps) {
  const nothing = mine.length === 0 && streaming.length === 0 && rentOrBuy.length === 0;
  return (
    <YStack role="region" aria-label="Where to watch" gap={6}>
      <Text
        role="heading"
        color="$text"
        fontFamily={fontFamilies.display}
        fontWeight={fontWeight.bold}
        fontSize={fontSize.heading}
        lineHeight={textLineHeight(24)}
      >
        Where to watch
      </Text>
      {mine.map((name) => (
        <Body key={name} fontWeight="600">
          {`On ${name} · one of your services`}
        </Body>
      ))}
      {streaming.length > 0 ? <Body>{`Streaming on ${streaming.join(", ")}`}</Body> : null}
      {rentOrBuy.length > 0 ? (
        <Body color="$textMuted">{`Rent or buy on ${rentOrBuy.join(", ")}`}</Body>
      ) : null}
      {nothing ? <Body color="$textMuted">Not streaming right now.</Body> : null}
      <JustWatchCredit />
    </YStack>
  );
}

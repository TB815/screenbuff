"use client";

import { personPath } from "@screenbuff/catalog";
import type { CreditWithPerson } from "@screenbuff/db";
import { Body, EmptyState, Heading } from "@screenbuff/ui";
import { XStack, YStack } from "tamagui";
import { Grid } from "../Content";
import { TextLink } from "../TextLink";

function CreditRow({ credit }: { credit: CreditWithPerson }) {
  return (
    <XStack gap={8} alignItems="baseline" flexWrap="wrap">
      <TextLink href={personPath(credit.person)} color="$text">
        {credit.person.name}
      </TextLink>
      {credit.role ? <Body color="$textMuted">{credit.role}</Body> : null}
    </XStack>
  );
}

/** Cast in billing order, then the crew. Each name opens that person's page. */
export function CastTab({ credits }: { credits: CreditWithPerson[] }) {
  const cast = credits.filter((c) => c.kind === "cast");
  const crew = credits.filter((c) => c.kind === "crew");
  if (credits.length === 0) {
    return <EmptyState title="No cast or crew listed yet" />;
  }
  return (
    <Grid>
      {cast.length > 0 ? (
        <YStack gap={10}>
          <Heading render="h2" fontSize={20}>
            Cast
          </Heading>
          {cast.map((c) => (
            <CreditRow key={`${c.person.id}:${c.role}`} credit={c} />
          ))}
        </YStack>
      ) : null}
      {crew.length > 0 ? (
        <YStack gap={10}>
          <Heading render="h2" fontSize={20}>
            Crew
          </Heading>
          {crew.map((c) => (
            <CreditRow key={`${c.person.id}:${c.role}`} credit={c} />
          ))}
        </YStack>
      ) : null}
    </Grid>
  );
}

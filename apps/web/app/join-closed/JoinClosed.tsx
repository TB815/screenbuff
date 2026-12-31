"use client";

import { JOIN_CLOSED_COPY } from "@screenbuff/db";
import { Body, Heading } from "@screenbuff/ui";
import { Page } from "../components/Page";
import { TextLink } from "../components/TextLink";

export function JoinClosed({ email }: { email: string }) {
  return (
    <Page>
      <Heading render="h1">{JOIN_CLOSED_COPY.title}</Heading>
      <Body color="$textSoft">{JOIN_CLOSED_COPY.body}</Body>
      <Body color="$textSoft">{JOIN_CLOSED_COPY.mistake}</Body>
      <TextLink href={`mailto:${email}`} external>
        {email}
      </TextLink>
    </Page>
  );
}

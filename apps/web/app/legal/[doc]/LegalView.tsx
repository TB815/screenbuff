"use client";

import { Heading, LegalText } from "@screenbuff/ui";
import { YStack } from "tamagui";

export function LegalView(props: { title: string; body: string; published: string[] }) {
  return (
    <YStack gap={20}>
      <Heading render="h1" fontSize={40}>
        {props.title}
      </Heading>
      <LegalText body={props.body} published={props.published} />
    </YStack>
  );
}

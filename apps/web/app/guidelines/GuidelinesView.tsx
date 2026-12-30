"use client";

import { Body, Heading } from "@screenbuff/ui";
import { YStack } from "tamagui";
import { TextLink } from "../components/TextLink";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <YStack gap={6} role="group" aria-label={title}>
      <Heading render="h2" fontSize={22}>
        {title}
      </Heading>
      {children}
    </YStack>
  );
}

export function GuidelinesView({ appName, email }: { appName: string; email: string }) {
  return (
    <YStack gap={28} maxWidth={640}>
      <YStack gap={8}>
        <Heading render="h1" fontSize={40}>
          Community guidelines
        </Heading>
        <Body color="$textSoft">
          {appName} is for talking about movies and shows with people who love them. These are the
          ground rules that keep it that way.
        </Body>
      </YStack>
      <Section title="Be kind">
        <Body color="$textSoft">
          Disagree about the ending all you like. Argue with the take, not the person.
        </Body>
      </Section>
      <Section title="No harassment or hate">
        <Body color="$textSoft">
          No bullying, threats, slurs, or attacks on people for who they are.
        </Body>
      </Section>
      <Section title="Tag spoilers">
        <Body color="$textSoft">
          If your review gives away the plot, switch on &quot;Contains spoilers&quot; so it stays
          hidden until someone chooses to read it.
        </Body>
      </Section>
      <Section title="No spam">
        <Body color="$textSoft">
          No ads, repeated posts, or self-promotion. Links are held back on brand-new accounts.
        </Body>
      </Section>
      <Section title="Nothing sexual or illegal">
        <Body color="$textSoft">
          No sexual or graphic content, and nothing that breaks the law.
        </Body>
      </Section>
      <Section title="What happens when someone breaks the rules">
        <Body color="$textSoft">
          We start with a warning. If it keeps happening, the account is limited for 7 days (no
          review text, comments or lists), then suspended for 14 days, then banned. Serious cases
          can skip straight to a ban. We can also remove the thing that broke the rules. Strikes
          older than a year stop counting.
        </Body>
      </Section>
      <Section title="Automatic checks">
        <Body color="$textSoft">
          What you post may be checked automatically for things that break these rules, in some
          cases by outside services.
        </Body>
      </Section>
      <Section title="How to report">
        <Body color="$textSoft">
          Use the flag on a review, comment or list, or &quot;Report&quot; in the ⋯ menu on a
          profile. You can also mute or block anyone from there. Reports are private: the person you
          report is never told it was you.
        </Body>
      </Section>
      <Section title="How to appeal">
        <Body color="$textSoft">
          If you think we got it wrong, email us at the address below and say what happened. We will
          take another look and put things back if we agree.
        </Body>
      </Section>
      <Section title="Copyright">
        <Body color="$textSoft">
          If something here infringes your copyright, email a notice to {email} with what was copied
          and where to find it.
        </Body>
      </Section>
      <Section title="Contact">
        <TextLink href={`mailto:${email}`} external>
          {email}
        </TextLink>
      </Section>
    </YStack>
  );
}

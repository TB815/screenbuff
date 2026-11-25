"use client";

import { imageUrl, titlePath } from "@screenbuff/catalog";
import type { PersonCredit, PersonPage } from "@screenbuff/db";
import { Body, EmptyState, Heading, Poster, Switch, textLineHeight } from "@screenbuff/ui";
import Image from "next/image";
import { useMemo, useState } from "react";
import { XStack, YStack } from "tamagui";
import { yearOf } from "../../../lib/format";
import { Content, Grid } from "../../components/Content";
import { BlockLink } from "../../components/TextLink";

const GROUPS: { key: keyof PersonPage["credits"]; label: string }[] = [
  { key: "acting", label: "Acting" },
  { key: "directing", label: "Directing" },
  { key: "writing", label: "Writing" },
  { key: "other", label: "Crew" },
];

function Photo({ name, path }: { name: string; path: string | null }) {
  const src = imageUrl(path, "w300");
  if (src) {
    return (
      <Image
        src={src}
        alt={`Photo of ${name}`}
        width={180}
        height={270}
        style={{ borderRadius: 8, objectFit: "cover", flexShrink: 0 }}
      />
    );
  }
  return (
    <YStack
      aria-hidden
      width={180}
      height={270}
      flexShrink={0}
      borderRadius={8}
      backgroundColor="$surface2"
      alignItems="center"
      justifyContent="center"
    >
      <Heading fontSize={48} lineHeight={textLineHeight(52)} color="$textMuted">
        {name
          .split(" ")
          .map((w) => w[0])
          .slice(0, 2)
          .join("")}
      </Heading>
    </YStack>
  );
}

function CreditCard({ credit, seen }: { credit: PersonCredit; seen: boolean }) {
  const t = credit.title;
  const year = yearOf(t.release_date);
  const path = titlePath({
    media_type: t.media_type as "movie" | "tv",
    tmdb_id: t.tmdb_id,
    name: t.name,
  });
  return (
    <BlockLink href={path} label={year ? `${t.name} (${year})` : t.name}>
      <XStack gap={14} alignItems="center" opacity={{ default: 1, hover: 0.85 }}>
        <Poster
          title={t.name}
          kind={t.media_type === "tv" ? "tv" : "film"}
          imageUrl={imageUrl(t.poster_path, "w185")}
          size="sm"
        />
        <YStack flex={1} gap={2}>
          <Body fontWeight="600">{t.name}</Body>
          <Body color="$textMuted" fontSize={13}>
            {[year, credit.role, seen ? "Seen" : null].filter(Boolean).join(" · ")}
          </Body>
        </YStack>
      </XStack>
    </BlockLink>
  );
}

/** A person's page: photo, name, what they're known for and their filmography by role. */
export function PersonView({
  person,
  seenTitleIds,
}: {
  person: PersonPage;
  /** Titles the signed-in person has logged; null when signed out. */
  seenTitleIds: number[] | null;
}) {
  const [hideSeen, setHideSeen] = useState(false);
  const seen = useMemo(() => new Set(seenTitleIds ?? []), [seenTitleIds]);
  const allTitles = new Set(
    GROUPS.flatMap(({ key }) => person.credits[key].map((c) => c.title.id)),
  );
  const seenCount = [...allTitles].filter((id) => seen.has(id)).length;
  const groups = GROUPS.map(({ key, label }) => ({
    key,
    label,
    credits: person.credits[key].filter((c) => !(hideSeen && seen.has(c.title.id))),
  })).filter((g) => g.credits.length > 0);

  return (
    <Content>
      <YStack gap={40}>
        <div style={{ display: "flex", gap: 32, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Photo name={person.name} path={person.profile_path} />
          <YStack gap={8} flex={1} minWidth={260}>
            <Heading render="h1" fontSize={56} lineHeight={textLineHeight(58)} letterSpacing={-1.7}>
              {person.name}
            </Heading>
            {person.known_for_department ? (
              <Body color="$textMuted">Known for {person.known_for_department}</Body>
            ) : null}
            {seenTitleIds !== null && allTitles.size > 0 ? (
              <YStack gap={4} marginTop={8} maxWidth={320}>
                <Body fontWeight="600">
                  You&apos;ve seen {seenCount} of {allTitles.size}
                </Body>
                <Switch label="Hide what I've seen" checked={hideSeen} onChange={setHideSeen} />
              </YStack>
            ) : null}
          </YStack>
        </div>

        {person.biography ? (
          <Body color="$textSoft" maxWidth={720}>
            {person.biography}
          </Body>
        ) : null}

        {groups.map((group) => (
          <YStack key={group.key} gap={16}>
            <Heading render="h2">{group.label}</Heading>
            <Grid min={280}>
              {group.credits.map((c) => (
                <CreditCard
                  key={`${c.title.id}:${c.role}`}
                  credit={c}
                  seen={seen.has(c.title.id)}
                />
              ))}
            </Grid>
          </YStack>
        ))}

        {groups.length === 0 ? (
          <EmptyState title={hideSeen ? "You've seen all of it" : "No titles listed yet"} />
        ) : null}
      </YStack>
    </Content>
  );
}

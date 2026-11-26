"use client";

import type { TitleRow } from "@screenbuff/db";
import { Body } from "@screenbuff/ui";
import { XStack, YStack } from "tamagui";

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The film's facts: original title, genres, release date, language, budget and box office. */
export function DetailsTab({ title }: { title: TitleRow }) {
  const rows: [string, string | null][] = [
    [
      "Original title",
      title.original_name && title.original_name !== title.name ? title.original_name : null,
    ],
    ["Genres", title.genres.length > 0 ? title.genres.join(", ") : null],
    ["Released", title.release_date],
    ["Status", title.status],
    ["Language", title.original_language ? languageName(title.original_language) : null],
    ["Budget", title.budget ? usd(title.budget) : null],
    ["Box office", title.revenue ? usd(title.revenue) : null],
  ];
  const shown = rows.filter((row): row is [string, string] => row[1] !== null);
  if (shown.length === 0) return <Body color="$textMuted">No details yet.</Body>;
  return (
    <YStack gap={10} maxWidth={640}>
      {shown.map(([label, value]) => (
        <XStack key={label} gap={16}>
          <Body color="$textMuted" width={140} flexShrink={0}>
            {label}
          </Body>
          <Body flex={1}>{value}</Body>
        </XStack>
      ))}
    </YStack>
  );
}

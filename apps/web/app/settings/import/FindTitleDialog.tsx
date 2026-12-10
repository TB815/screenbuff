"use client";

import { imageUrl } from "@screenbuff/catalog";
import { ensureTitle, matchItem, searchCatalog, titleKey, type SearchResult } from "@screenbuff/db";
import { Body, Poster, SearchField, Sheet } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { Button as TamaguiButton, XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

const DEBOUNCE_MS = 250;

/**
 * "Find it": the title search in a dialog, limited to movies and shows. Picking one pairs it with
 * the import entry that could not be matched on its own.
 */
export function FindTitleDialog({
  item,
  onClose,
  onMatched,
}: {
  item: { id: number; name: string; year: number | null; media: "movie" | "tv" };
  onClose: () => void;
  /** The match was saved; the entry can leave the list. */
  onMatched: () => void;
}) {
  const [text, setText] = useState(item.name);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const query = text.trim();
    if (!query) {
      setResults([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      searchCatalog(createClient(), query)
        .then((found) => {
          if (stale) return;
          setSearchFailed(false);
          setResults(found.filter((r) => r.kind === "title" && r.media_type === item.media));
        })
        .catch(() => {
          if (!stale) setSearchFailed(true);
        });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text, item.media]);

  async function pick(result: SearchResult) {
    if (!result.media_type) return;
    setSaving(titleKey(result));
    setError(null);
    try {
      const client = createClient();
      const stored = await ensureTitle(client, result.media_type, result.tmdb_id);
      if (stored.status !== "ok") throw new Error(stored.status);
      await matchItem(client, item.id, stored.title_id);
    } catch {
      setSaving(null);
      setError("We couldn't save that match. Try again.");
      return;
    }
    onMatched();
  }

  return (
    <Sheet open title="Find the right title" onClose={onClose}>
      <YStack gap={12}>
        <Body color="$textMuted">
          {item.year != null
            ? `Looking for ${item.name} (${item.year}).`
            : `Looking for ${item.name}.`}
        </Body>
        <SearchField
          value={text}
          onChangeText={setText}
          label="Search for the title"
          placeholder="Search for a title"
        />
        {searchFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t search right now. Try again in a minute.
          </Body>
        ) : null}
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        <XStack flexWrap="wrap" gap={12}>
          {results.map((r) => {
            const key = titleKey(r);
            const label = r.year ? `${r.name} (${r.year})` : r.name;
            return (
              <TamaguiButton
                key={key}
                role="button"
                aria-label={label}
                disabled={saving !== null}
                onPress={() => void pick(r)}
                width={104}
                height="auto"
                padding={8}
                flexDirection="column"
                alignItems="center"
                gap={6}
                borderWidth={0}
                borderRadius={12}
                backgroundColor="transparent"
                cursor="pointer"
              >
                <Poster
                  title={r.name}
                  kind={r.media_type === "tv" ? "tv" : "film"}
                  imageUrl={imageUrl(r.image_path, "w185")}
                  size="sm"
                />
                <Body fontSize={13} textAlign="center" numberOfLines={2}>
                  {saving === key ? "Saving…" : label}
                </Body>
              </TamaguiButton>
            );
          })}
        </XStack>
      </YStack>
    </Sheet>
  );
}

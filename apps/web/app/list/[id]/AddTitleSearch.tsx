"use client";

import { imageUrl } from "@screenbuff/catalog";
import {
  ensureTitle,
  ListError,
  listErrorCopy,
  searchCatalog,
  type SearchResult,
} from "@screenbuff/db";
import { Body, Poster, SearchField } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { Button as TamaguiButton, XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

const DEBOUNCE_MS = 250;

/** "Search titles to add": catalog search whose results add the title when pressed. */
export function AddTitleSearch({
  inList,
  onAdd,
}: {
  /** "movie:123" keys (media type and TMDB id) of titles already on the list. */
  inList: Set<string>;
  /** Adds the stored title; reject to show an error. */
  onAdd: (titleId: number) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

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
          setResults(found.filter((r) => r.kind === "title" && r.media_type));
        })
        .catch(() => {
          if (!stale) setSearchFailed(true);
        });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);

  async function add(r: SearchResult) {
    const key = `${r.media_type}:${r.tmdb_id}`;
    setAdding(key);
    setAddError(null);
    try {
      // Search results may not be stored yet; this stores the title and gives its id.
      const stored = await ensureTitle(createClient(), r.media_type!, r.tmdb_id);
      if (stored.status !== "ok") throw new Error(stored.status);
      await onAdd(stored.title_id);
    } catch (e) {
      setAddError(
        e instanceof ListError ? listErrorCopy(e) : "We couldn't add that title. Try again.",
      );
    } finally {
      setAdding(null);
    }
  }

  return (
    <YStack gap={12}>
      <SearchField
        value={text}
        onChangeText={setText}
        label="Search titles to add"
        placeholder="Add a movie or show"
      />
      {searchFailed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t search right now. Try again in a minute.
        </Body>
      ) : null}
      {addError ? (
        <Body role="alert" color="$danger">
          {addError}
        </Body>
      ) : null}
      {results.length > 0 ? (
        <XStack flexWrap="wrap" gap={12}>
          {results.map((r) => {
            const key = `${r.media_type}:${r.tmdb_id}`;
            const added = inList.has(key);
            return (
              <TamaguiButton
                key={key}
                role="button"
                aria-label={added ? `${r.name} is on the list` : `Add ${r.name}`}
                disabled={added || adding !== null}
                onPress={() => void add(r)}
                width={104}
                height="auto"
                padding={8}
                flexDirection="column"
                alignItems="center"
                gap={6}
                borderWidth={0}
                borderRadius={12}
                backgroundColor="transparent"
                opacity={added ? 0.5 : 1}
                cursor={added ? "default" : "pointer"}
              >
                <Poster
                  title={r.name}
                  kind={r.media_type === "tv" ? "tv" : "film"}
                  imageUrl={imageUrl(r.image_path, "w185")}
                  size="sm"
                />
                <Body fontSize={13} textAlign="center" numberOfLines={2}>
                  {adding === key ? "Adding…" : added ? `${r.name} ✓` : r.name}
                </Body>
              </TamaguiButton>
            );
          })}
        </XStack>
      ) : null}
    </YStack>
  );
}

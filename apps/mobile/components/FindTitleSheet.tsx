import { imageUrl } from "@screenbuff/catalog";
import { ensureTitle, matchItem, searchCatalog, titleKey, type SearchResult } from "@screenbuff/db";
import { Body, Poster, SearchField, Sheet } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { ErrorText } from "./ErrorText";
import { PressRow } from "./PressRow";

const DEBOUNCE_MS = 250;

/**
 * "Find it": the title search in a sheet, limited to the same kind of title (movie or show) as
 * the entry. Picking one pairs it with the import entry that could not be matched on its own.
 * Same words and steps as the web's FindTitleDialog.
 */
export function FindTitleSheet({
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
      searchCatalog(supabase(), query)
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
      const client = supabase();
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
          testID="find-title-search"
        />
        {searchFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t search right now. Try again in a minute.
          </Body>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <YStack gap={12}>
          {results.map((r) => {
            const key = titleKey(r);
            const label = r.year ? `${r.name} (${r.year})` : r.name;
            return (
              <PressRow
                key={key}
                label={label}
                onPress={() => {
                  if (saving === null) void pick(r);
                }}
              >
                <Poster
                  title={r.name}
                  kind={r.media_type === "tv" ? "tv" : "film"}
                  imageUrl={imageUrl(r.image_path, "w185")}
                  size="sm"
                />
                <Body flex={1} fontWeight="600">
                  {saving === key ? "Saving…" : label}
                </Body>
              </PressRow>
            );
          })}
        </YStack>
      </YStack>
    </Sheet>
  );
}

import { imageUrl } from "@screenbuff/catalog";
import { listErrorCopy, searchCatalog, titleKey, type SearchResult } from "@screenbuff/db";
import { Body, Poster, SearchField } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { ErrorText } from "../ErrorText";

const DEBOUNCE_MS = 250;

/** "Search titles to add": catalog search whose results add the title when pressed. */
export function AddTitleSearch({
  inList,
  onAdd,
}: {
  /** "movie:123" keys (media type and TMDB id) of titles already on the list. */
  inList: Set<string>;
  /** Adds it; reject to show an error. */
  onAdd: (result: SearchResult) => Promise<void>;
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
      searchCatalog(supabase(), query)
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
    setAdding(titleKey(r));
    setAddError(null);
    try {
      await onAdd(r);
    } catch (e) {
      setAddError(listErrorCopy(e, "We couldn't add that title. Try again."));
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
        testID="list-add-search"
      />
      {searchFailed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t search right now. Try again in a minute.
        </Body>
      ) : null}
      <ErrorText>{addError}</ErrorText>
      {results.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 12 }}
        >
          {results.map((r) => {
            const key = titleKey(r);
            const added = inList.has(key);
            return (
              <Pressable
                key={key}
                role="button"
                aria-label={added ? `${r.name} is on the list` : `Add ${r.name}`}
                disabled={added || adding !== null}
                onPress={() => void add(r)}
                style={({ pressed }) => ({
                  width: 96,
                  alignItems: "center",
                  gap: 6,
                  opacity: added ? 0.5 : pressed ? 0.85 : 1,
                })}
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
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </YStack>
  );
}

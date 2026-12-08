import { track } from "@screenbuff/analytics";
import { imageUrl, personPath, titlePath } from "@screenbuff/catalog";
import {
  searchCatalog,
  searchPeopleAndLists,
  searchStatus,
  type PeopleListResult,
  type SearchHalf,
  type SearchResult,
} from "@screenbuff/db";
import { Body, EmptyState, Heading, Poster, SearchField } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image } from "react-native";
import { YStack } from "tamagui";
import { Loading } from "../../components/LoadStates";
import { PeopleAndLists } from "../../components/PeopleAndLists";
import { PressRow } from "../../components/PressRow";
import { Scroller } from "../../components/Scroller";
import { supabase } from "../../lib/supabase";

const DEBOUNCE_MS = 250;

function resultPath(r: SearchResult): string {
  if (r.kind === "person") return personPath(r);
  return titlePath({ media_type: r.media_type ?? "movie", tmdb_id: r.tmdb_id, name: r.name });
}

function ResultRow({ result }: { result: SearchResult }) {
  const router = useRouter();
  const isPerson = result.kind === "person";
  const kind = result.media_type === "tv" ? "TV" : "Film";
  const detail = isPerson ? "Person" : [kind, result.year].filter(Boolean).join(" · ");
  const photo = isPerson ? imageUrl(result.image_path, "w185") : null;
  return (
    <PressRow label={`${result.name}, ${detail}`} onPress={() => router.push(resultPath(result))}>
      {isPerson ? (
        <YStack
          width={56}
          height={56}
          borderRadius={999}
          overflow="hidden"
          backgroundColor="$surface3"
        >
          {photo ? (
            <Image
              source={{ uri: photo }}
              accessible={false}
              style={{ width: 56, height: 56 }}
              resizeMode="cover"
            />
          ) : null}
        </YStack>
      ) : (
        <Poster
          title={result.name}
          kind={result.media_type === "tv" ? "tv" : "film"}
          imageUrl={imageUrl(result.image_path, "w185")}
          size="sm"
        />
      )}
      <YStack flex={1} gap={2}>
        <Body fontWeight="600">{result.name}</Body>
        <Body color="$textMuted" fontSize={13}>
          {detail}
        </Body>
      </YStack>
    </PressRow>
  );
}

function Group({ title, results }: { title: string; results: SearchResult[] }) {
  if (results.length === 0) return null;
  return (
    <YStack gap={12}>
      <Heading fontSize={20}>{title}</Heading>
      <YStack gap={12}>
        {results.map((r) => (
          <ResultRow key={`${r.kind}:${r.media_type ?? ""}:${r.tmdb_id}`} result={r} />
        ))}
      </YStack>
    </YStack>
  );
}

/**
 * Search as you type, the same as the web: the query waits 250ms after the last keystroke,
 * then goes to the catalog function and to Screenbuff's own people and lists. Each shows as
 * soon as it's in, and only for the newest query. Analytics only ever hears how many results came back, never what was typed.
 */
export default function Search() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [titles, setTitles] = useState<SearchHalf<SearchResult>>();
  const [social, setSocial] = useState<SearchHalf<PeopleListResult>>();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    setTitles(undefined);
    setSocial(undefined);
    if (!query) return;
    let stale = false;
    const client = supabase();
    searchCatalog(client, query).then(
      (results) => {
        if (stale) return;
        setTitles(results);
        track("title_searched", { results: results.length });
      },
      () => {
        if (!stale) setTitles(null);
      },
    );
    searchPeopleAndLists(client, query).then(
      (results) => {
        if (!stale) setSocial(results);
      },
      () => {
        if (!stale) setSocial(null);
      },
    );
    return () => {
      stale = true;
    };
  }, [query]);

  const status = query ? searchStatus(titles, social) : null;

  return (
    <Scroller>
      <YStack gap={14}>
        <Heading>Search</Heading>
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder="Find a movie, show or person"
          testID="search"
        />
      </YStack>

      {!query ? <Body color="$textMuted">Search for a movie, a show or a person.</Body> : null}
      {status === "searching" ? <Loading label="Searching" /> : null}
      {status === "failed" ? (
        <EmptyState glyph="!" title="We couldn't search right now. Try again in a minute." />
      ) : null}
      {status === "empty" ? <EmptyState title="Nothing yet. Try a different spelling?" /> : null}
      <Group title="Movies & shows" results={titles?.filter((r) => r.kind === "title") ?? []} />
      <Group title="Cast & crew" results={titles?.filter((r) => r.kind === "person") ?? []} />
      <PeopleAndLists results={social ?? []} />
    </Scroller>
  );
}

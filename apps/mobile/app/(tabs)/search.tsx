import { track } from "@screenbuff/analytics";
import { imageUrl, personPath, titlePath } from "@screenbuff/catalog";
import { searchCatalog, type SearchResult } from "@screenbuff/db";
import { Body, EmptyState, Heading, Poster, SearchField } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image } from "react-native";
import { YStack } from "tamagui";
import { Loading } from "../../components/LoadStates";
import { PressRow } from "../../components/PressRow";
import { Scroller } from "../../components/Scroller";
import { supabase } from "../../lib/supabase";

const DEBOUNCE_MS = 250;

type State =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "done"; results: SearchResult[] }
  | { phase: "failed" };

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
 * then goes to the catalog function. Only the newest answer is shown. Analytics only ever
 * hears how many results came back, never what was typed.
 */
export default function Search() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ phase: "idle" });

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!query) {
      setState({ phase: "idle" });
      return;
    }
    let stale = false;
    setState({ phase: "loading" });
    searchCatalog(supabase(), query)
      .then((results) => {
        if (stale) return;
        setState({ phase: "done", results });
        track("title_searched", { results: results.length });
      })
      .catch(() => {
        if (!stale) setState({ phase: "failed" });
      });
    return () => {
      stale = true;
    };
  }, [query]);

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

      {state.phase === "idle" ? (
        <Body color="$textMuted">Search for a movie, a show or a person.</Body>
      ) : null}
      {state.phase === "loading" ? <Loading label="Searching" /> : null}
      {state.phase === "failed" ? (
        <EmptyState glyph="!" title="We couldn't search right now. Try again in a minute." />
      ) : null}
      {state.phase === "done" && state.results.length === 0 ? (
        <EmptyState title="Nothing yet. Try a different spelling?" />
      ) : null}
      {state.phase === "done" ? (
        <YStack gap={28}>
          <Group title="Movies & shows" results={state.results.filter((r) => r.kind === "title")} />
          <Group title="People" results={state.results.filter((r) => r.kind === "person")} />
        </YStack>
      ) : null}
    </Scroller>
  );
}

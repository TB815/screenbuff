"use client";

import { track } from "@screenbuff/analytics";
import { imageUrl, personPath, titlePath } from "@screenbuff/catalog";
import {
  searchCatalog,
  searchPeopleAndLists,
  type PeopleListResult,
  type SearchResult,
} from "@screenbuff/db";
import { Body, EmptyState, Heading, Poster, SearchField, Skeleton } from "@screenbuff/ui";
import Image from "next/image";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { Content, Grid } from "../components/Content";
import { BlockLink } from "../components/TextLink";
import { PeopleAndLists } from "./PeopleAndLists";

const DEBOUNCE_MS = 250;

type State =
  | { phase: "idle" }
  | { phase: "loading" }
  // Null: that half of the search failed.
  | { phase: "done"; results: SearchResult[] | null; social: PeopleListResult[] | null };

function resultPath(r: SearchResult): string {
  if (r.kind === "person") return personPath(r);
  return titlePath({ media_type: r.media_type ?? "movie", tmdb_id: r.tmdb_id, name: r.name });
}

function ResultRow({ result }: { result: SearchResult }) {
  const isPerson = result.kind === "person";
  const kind = result.media_type === "tv" ? "TV" : "Film";
  const detail = isPerson ? "Person" : [kind, result.year].filter(Boolean).join(" · ");
  return (
    <BlockLink href={resultPath(result)} label={`${result.name}, ${detail}`}>
      <XStack gap={14} alignItems="center" opacity={{ default: 1, hover: 0.85 }}>
        {isPerson ? (
          <YStack
            width={56}
            height={56}
            borderRadius={999}
            overflow="hidden"
            backgroundColor="$surface3"
          >
            {result.image_path ? (
              <Image
                src={imageUrl(result.image_path, "w185") as string}
                alt=""
                width={56}
                height={56}
                style={{ objectFit: "cover" }}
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
      </XStack>
    </BlockLink>
  );
}

function Group({ title, results }: { title: string; results: SearchResult[] }) {
  if (results.length === 0) return null;
  return (
    <YStack gap={16}>
      <Heading render="h2">{title}</Heading>
      <Grid min={280}>
        {results.map((r) => (
          <ResultRow key={`${r.kind}:${r.media_type ?? ""}:${r.tmdb_id}`} result={r} />
        ))}
      </Grid>
    </YStack>
  );
}

/**
 * Search as you type. The query waits 250ms after the last keystroke, then goes into the URL
 * (so a search can be shared or reloaded) and to the catalog function. Analytics only ever
 * hears how many results came back, never what was typed.
 */
export function SearchView({ initialQuery }: { initialQuery: string }) {
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [state, setState] = useState<State>({ phase: "idle" });

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    // Updates the address bar without asking the server to render the page again.
    const url = query ? `/search?q=${encodeURIComponent(query)}` : "/search";
    if (`${window.location.pathname}${window.location.search}` !== url) {
      window.history.replaceState(null, "", url);
    }
    if (!query) {
      setState({ phase: "idle" });
      return;
    }
    let stale = false;
    setState({ phase: "loading" });
    const client = createClient();
    // Two searches: the catalog, and Screenbuff's people and lists. Either can fail alone.
    void Promise.all([
      searchCatalog(client, query).catch(() => null),
      searchPeopleAndLists(client, query).catch(() => null),
    ]).then(([results, social]) => {
      if (stale) return;
      setState({ phase: "done", results, social });
      if (results) track("title_searched", { results: results.length });
    });
    return () => {
      stale = true;
    };
  }, [query]);

  const results = state.phase === "done" ? (state.results ?? []) : [];
  const social = state.phase === "done" ? (state.social ?? []) : [];
  const nothing = state.phase === "done" && results.length === 0 && social.length === 0;
  // Say so when titles couldn't load, or when a failure may be why there is nothing to show.
  const failed =
    state.phase === "done" && (state.results === null || (nothing && state.social === null));

  return (
    <Content>
      <YStack gap={32}>
        <YStack gap={16} maxWidth={640}>
          <Heading render="h1" fontSize={40}>
            Search
          </Heading>
          <SearchField
            value={text}
            onChangeText={setText}
            placeholder="Find a movie, show or person"
          />
        </YStack>

        {state.phase === "idle" ? (
          <Body color="$textMuted">Search for a movie, a show or a person.</Body>
        ) : null}
        {state.phase === "loading" ? (
          <YStack gap={12} aria-busy role="status" aria-label="Searching">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} width="100%" height={64} />
            ))}
          </YStack>
        ) : null}
        {failed ? (
          <EmptyState glyph="!" title="We couldn't search right now. Try again in a minute." />
        ) : null}
        {nothing && !failed ? <EmptyState title="Nothing yet. Try a different spelling?" /> : null}
        {state.phase === "done" ? (
          <>
            <Group title="Movies & shows" results={results.filter((r) => r.kind === "title")} />
            <Group title="Cast & crew" results={results.filter((r) => r.kind === "person")} />
            <PeopleAndLists results={social} />
          </>
        ) : null}
      </YStack>
    </Content>
  );
}

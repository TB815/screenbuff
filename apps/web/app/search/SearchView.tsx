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

/** One half of a search: undefined while it's running, null when it failed. */
type Half<T> = T[] | null | undefined;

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
  // The catalog, and Screenbuff's own people and lists. Each shows as soon as it's in.
  const [titles, setTitles] = useState<Half<SearchResult>>();
  const [social, setSocial] = useState<Half<PeopleListResult>>();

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
    setTitles(undefined);
    setSocial(undefined);
    if (!query) return;
    let stale = false;
    const client = createClient();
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

  const nothing = !titles?.length && !social?.length;
  const done = titles !== undefined && social !== undefined;
  // Say so when titles couldn't load, or when a failure may be why there is nothing to show.
  const failed = titles === null || (done && nothing && social === null);
  const searching = !failed && (titles === undefined || (nothing && !done));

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

        {!query ? <Body color="$textMuted">Search for a movie, a show or a person.</Body> : null}
        {query && searching ? (
          <YStack gap={12} aria-busy role="status" aria-label="Searching">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} width="100%" height={64} />
            ))}
          </YStack>
        ) : null}
        {query && failed ? (
          <EmptyState glyph="!" title="We couldn't search right now. Try again in a minute." />
        ) : null}
        {query && done && nothing && !failed ? (
          <EmptyState title="Nothing yet. Try a different spelling?" />
        ) : null}
        <Group title="Movies & shows" results={titles?.filter((r) => r.kind === "title") ?? []} />
        <Group title="Cast & crew" results={titles?.filter((r) => r.kind === "person") ?? []} />
        <PeopleAndLists results={social ?? []} />
      </YStack>
    </Content>
  );
}

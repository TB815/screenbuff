"use client";

import { track } from "@screenbuff/analytics";
import { imageUrl } from "@screenbuff/catalog";
import { ensureTitle, saveFavorites, searchCatalog, type SearchResult } from "@screenbuff/db";
import { Body, Button, IconButton, Poster, SearchField } from "@screenbuff/ui";
import { useEffect, useState } from "react";
import { Button as TamaguiButton, XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { WelcomeStep } from "../WelcomeStep";

export type FavoritePick = {
  mediaType: "movie" | "tv";
  tmdbId: number;
  /** Our id for the title; search results only have TMDB's until they're saved. */
  titleId?: number;
  name: string;
  posterPath: string | null;
};

const MAX_PER_TYPE = 5;
const DEBOUNCE_MS = 250;
const saveFailed = "We couldn't save that just now. Try again in a moment.";

const sameTitle = (a: FavoritePick, b: { mediaType: string; tmdbId: number }) =>
  a.mediaType === b.mediaType && a.tmdbId === b.tmdbId;

function fromResult(r: SearchResult): FavoritePick {
  return {
    mediaType: r.media_type === "tv" ? "tv" : "movie",
    tmdbId: r.tmdb_id,
    name: r.name,
    posterPath: r.image_path,
  };
}

/** Our title id for a pick, making sure the title is stored first. */
async function titleIdFor(pick: FavoritePick): Promise<number> {
  if (pick.titleId !== undefined) return pick.titleId;
  const result = await ensureTitle(createClient(), pick.mediaType, pick.tmdbId);
  if (result.status !== "ok") throw new Error(`ensure_${result.status}`);
  return result.title_id;
}

/**
 * Setup step 1: search and tap up to 5 movies and 5 shows. "Next" saves them and moves on to
 * services; "Skip for now" moves on without saving. With `doneHref` (editing from the profile)
 * the buttons are "Save" and "Cancel" and both go back there.
 */
export function FavoritesForm({
  initial,
  doneHref,
}: {
  initial: FavoritePick[];
  doneHref: string | null;
}) {
  const [picks, setPicks] = useState(initial);
  const [text, setText] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [notice, setNotice] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const next = doneHref ?? "/welcome/services";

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
          setResults(found.filter((r) => r.kind === "title"));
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

  function toggle(pick: FavoritePick) {
    setNotice(undefined);
    if (picks.some((p) => sameTitle(p, pick))) {
      setPicks(picks.filter((p) => !sameTitle(p, pick)));
      return;
    }
    if (picks.filter((p) => p.mediaType === pick.mediaType).length >= MAX_PER_TYPE) {
      setNotice(
        pick.mediaType === "tv" ? "You can pick up to 5 shows." : "You can pick up to 5 movies.",
      );
      return;
    }
    setPicks([...picks, pick]);
  }

  async function save() {
    setBusy(true);
    setNotice(undefined);
    try {
      const client = createClient();
      const ids = await Promise.all(picks.map(titleIdFor));
      const of = (type: "movie" | "tv") => ids.filter((_, i) => picks[i]!.mediaType === type);
      await saveFavorites(client, "movie", of("movie"));
      await saveFavorites(client, "tv", of("tv"));
    } catch {
      setBusy(false);
      setNotice(saveFailed);
      return;
    }
    if (picks.length > 0) track("favorites_picked", { count: picks.length });
    window.location.assign(next);
  }

  const movies = picks.filter((p) => p.mediaType === "movie").length;
  const shows = picks.length - movies;

  return (
    <WelcomeStep
      step={1}
      title="Pick a few favorites"
      help="Up to 5 movies and 5 shows. They go on your profile and help us find you something good."
      actions={
        <>
          <Button
            label={doneHref ? "Cancel" : "Skip for now"}
            variant="ghost"
            onPress={() => window.location.assign(next)}
          />
          <Button label={doneHref ? "Save" : "Next"} loading={busy} onPress={() => void save()} />
        </>
      }
    >
      <SearchField
        value={text}
        onChangeText={setText}
        label="Search movies and shows"
        placeholder="Search movies and shows"
      />
      {searchFailed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t search right now. Try again in a minute.
        </Body>
      ) : null}
      {results.length > 0 ? (
        <XStack flexWrap="wrap" gap={12}>
          {results.map((r) => {
            const pick = fromResult(r);
            const on = picks.some((p) => sameTitle(p, pick));
            const kind = pick.mediaType === "tv" ? "TV" : "Film";
            return (
              <TamaguiButton
                key={`${pick.mediaType}:${pick.tmdbId}`}
                role="button"
                aria-label={[r.name, kind, r.year].filter(Boolean).join(", ")}
                aria-pressed={on}
                onPress={() => toggle(pick)}
                width={104}
                height="auto"
                padding={8}
                flexDirection="column"
                alignItems="center"
                gap={6}
                borderWidth={2}
                borderColor={on ? "$accent" : "transparent"}
                borderRadius={12}
                backgroundColor={on ? "$accentSoft" : "transparent"}
                cursor="pointer"
              >
                <Poster
                  title={r.name}
                  kind={pick.mediaType === "tv" ? "tv" : "film"}
                  imageUrl={imageUrl(r.image_path, "w185")}
                  size="sm"
                />
                <Body fontSize={13} textAlign="center" numberOfLines={2}>
                  {r.name}
                </Body>
              </TamaguiButton>
            );
          })}
        </XStack>
      ) : null}

      <YStack gap={8}>
        <Body color="$textMuted" fontSize={13}>
          {`Movies ${movies} of 5 · Shows ${shows} of 5`}
        </Body>
        {picks.map((p) => (
          <XStack key={`${p.mediaType}:${p.tmdbId}`} alignItems="center" gap={8}>
            <Body flex={1} fontWeight="600">
              {p.name}
              <Body color="$textMuted" fontSize={12}>
                {p.mediaType === "tv" ? "  TV" : "  FILM"}
              </Body>
            </Body>
            <IconButton icon="x" label={`Remove ${p.name}`} onPress={() => toggle(p)} />
          </XStack>
        ))}
      </YStack>
      {notice ? (
        <Body role="alert" color="$danger">
          {notice}
        </Body>
      ) : null}
    </WelcomeStep>
  );
}

import { track } from "@screenbuff/analytics";
import { imageUrl } from "@screenbuff/catalog";
import {
  favoriteFromResult,
  favoritesCountLabel,
  favoritesFromSaved,
  getFavorites,
  SAVE_FAILED_COPY,
  sameFavorite,
  savePickedFavorites,
  searchCatalog,
  toggleFavorite,
  type FavoritePick,
  type SearchResult,
} from "@screenbuff/db";
import { Body, Button, Icon, IconButton, Poster, SearchField } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { View, XStack, YStack } from "tamagui";
import { Loading, Unavailable } from "../../components/LoadStates";
import { WelcomeStep } from "../../components/WelcomeStep";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

const DEBOUNCE_MS = 250;

/**
 * Setup step 1, "Pick a few favorites": search and tap up to 5 movies and 5 shows. "Next" saves
 * them and moves on to services; "Skip for now" moves on without saving. After setup, the
 * profile's "Edit" opens this screen too: then the buttons are "Save" and "Cancel" and both go
 * back. Same rules, words and analytics as the web's FavoritesForm.
 */
export default function Favorites() {
  const router = useRouter();
  const { state } = useAuth();
  const userId = state.status === "ready" ? state.userId : null;
  const editing = state.status === "ready" && state.onboarded;
  // Start from what you picked before (editing from your profile); null while that loads.
  const [picks, setPicks] = useState<FavoritePick[] | null>(null);
  // If loading fails we show "Try again", never an empty form: saving an empty form would
  // replace (wipe) the favorites we couldn't load.
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    setLoadFailed(false);
    getFavorites(supabase(), userId)
      .then((saved) => !stale && setPicks(favoritesFromSaved(saved)))
      .catch(() => !stale && setLoadFailed(true));
    return () => {
      stale = true;
    };
  }, [userId, attempt]);

  function leave() {
    if (!editing) router.replace("/welcome/services");
    else if (router.canGoBack()) router.back();
    else router.replace("/profile");
  }

  // The form (and its Save button) only appears once your saved favorites have loaded.
  if (!picks)
    return (
      <WelcomeStep step={1} title="Pick a few favorites" help="" actions={null}>
        {loadFailed ? <Unavailable onRetry={() => setAttempt((n) => n + 1)} /> : <Loading />}
      </WelcomeStep>
    );
  return <FavoritesForm initial={picks} editing={editing} onDone={leave} />;
}

function FavoritesForm({
  initial,
  editing,
  onDone,
}: {
  initial: FavoritePick[];
  editing: boolean;
  onDone(): void;
}) {
  const [picks, setPicks] = useState(initial);
  const [text, setText] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [notice, setNotice] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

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
    const next = toggleFavorite(picks, pick);
    setPicks(next.picks);
    setNotice(next.notice);
  }

  async function save() {
    setBusy(true);
    setNotice(undefined);
    try {
      await savePickedFavorites(supabase(), picks);
    } catch {
      setBusy(false);
      setNotice(SAVE_FAILED_COPY);
      return;
    }
    if (picks.length > 0) track("favorites_picked", { count: picks.length });
    onDone();
  }

  return (
    <WelcomeStep
      step={1}
      title="Pick a few favorites"
      help="Up to 5 movies and 5 shows. They go on your profile and help us find you something good."
      actions={
        <>
          <Button label={editing ? "Save" : "Next"} loading={busy} onPress={() => void save()} />
          <Button
            label={editing ? "Cancel" : "Skip for now"}
            variant="ghost"
            disabled={busy}
            onPress={onDone}
          />
        </>
      }
    >
      <SearchField
        value={text}
        onChangeText={setText}
        label="Search movies and shows"
        placeholder="Search movies and shows"
        testID="favorites-search"
      />
      {searchFailed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t search right now. Try again in a minute.
        </Body>
      ) : null}
      {results.length > 0 ? (
        <XStack flexWrap="wrap" gap={12} justifyContent="space-between">
          {results.map((r) => {
            const pick = favoriteFromResult(r);
            const on = picks.some((p) => sameFavorite(p, pick));
            const kind = pick.mediaType === "tv" ? "TV" : "Film";
            return (
              <Pressable
                key={`${pick.mediaType}:${pick.tmdbId}`}
                role="button"
                aria-label={[r.name, kind, r.year].filter(Boolean).join(", ")}
                aria-pressed={on}
                accessibilityState={{ selected: on }}
                onPress={() => toggle(pick)}
                style={{ width: 104, alignItems: "center", gap: 6 }}
              >
                <View
                  padding={4}
                  borderWidth={2}
                  borderRadius={12}
                  borderColor={on ? "$accent" : "transparent"}
                  opacity={picks.length > 0 && !on ? 0.55 : 1}
                >
                  <Poster
                    title={r.name}
                    kind={pick.mediaType === "tv" ? "tv" : "film"}
                    imageUrl={imageUrl(r.image_path, "w185")}
                    size="sm"
                  />
                  {on ? (
                    <View
                      position="absolute"
                      top={8}
                      right={8}
                      width={26}
                      height={26}
                      borderRadius={13}
                      backgroundColor="$sticker"
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Icon name="heart" size={15} color="$onSticker" />
                    </View>
                  ) : null}
                </View>
                <Body fontSize={13} textAlign="center" numberOfLines={2}>
                  {r.name}
                </Body>
              </Pressable>
            );
          })}
        </XStack>
      ) : null}

      <YStack gap={4}>
        <Body color="$textMuted" fontSize={13}>
          {favoritesCountLabel(picks)}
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

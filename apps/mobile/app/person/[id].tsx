import { imageUrl, titlePath } from "@screenbuff/catalog";
import { ensurePerson, getPerson, type PersonCredit, type PersonPage } from "@screenbuff/db";
import { Body, EmptyState, Heading, Poster, Switch, textLineHeight } from "@screenbuff/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Image } from "react-native";
import { XStack, YStack } from "tamagui";
import { Loading, NotFound, Unavailable } from "../../components/LoadStates";
import { PressRow } from "../../components/PressRow";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { useAuth } from "../../lib/auth";
import { loadCatalogItem, type Loaded } from "../../lib/catalog-load";
import { yearOf } from "../../lib/format";
import { supabase } from "../../lib/supabase";

const GROUPS: { key: keyof PersonPage["credits"]; label: string }[] = [
  { key: "acting", label: "Acting" },
  { key: "directing", label: "Directing" },
  { key: "writing", label: "Writing" },
  { key: "other", label: "Crew" },
];

type PersonData = {
  person: PersonPage;
  /** Titles the signed-in person has logged; null when signed out. */
  seenTitleIds: number[] | null;
};

/** Which of these titles the signed-in person has logged (any log counts as seen). */
async function loadSeenTitleIds(titleIds: number[]): Promise<number[]> {
  const client = supabase();
  const { data: session } = await client.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId || titleIds.length === 0) return [];
  const { data, error } = await client
    .from("logs")
    .select("title_id")
    .eq("user_id", userId)
    .in("title_id", titleIds);
  if (error) throw error;
  return [...new Set(data.map((row) => row.title_id))];
}

/** The same as the web's person page: the person, then (signed in) what you've seen. */
async function loadPersonScreen(
  param: string | string[] | undefined,
  signedIn: boolean,
): Promise<Loaded<PersonData>> {
  const client = supabase();
  const loaded = await loadCatalogItem(
    param,
    (id) => getPerson(client, id),
    (id) => ensurePerson(client, id),
  );
  if (loaded.status !== "ok") return loaded;
  const person = loaded.data;
  if (!signedIn) return { status: "ok", data: { person, seenTitleIds: null } };
  const titleIds = Object.values(person.credits).flatMap((group) => group.map((c) => c.title.id));
  try {
    const seen = await loadSeenTitleIds([...new Set(titleIds)]);
    return { status: "ok", data: { person, seenTitleIds: seen } };
  } catch {
    // The page is still worth showing without "You've seen X of Y".
    return { status: "ok", data: { person, seenTitleIds: null } };
  }
}

function Photo({ name, path }: { name: string; path: string | null }) {
  const src = imageUrl(path, "w185");
  if (src) {
    return (
      <Image
        source={{ uri: src }}
        accessibilityLabel={`Photo of ${name}`}
        style={{ width: 120, height: 180, borderRadius: 8 }}
        resizeMode="cover"
      />
    );
  }
  return (
    <YStack
      aria-hidden
      width={120}
      height={180}
      flexShrink={0}
      borderRadius={8}
      backgroundColor="$surface2"
      alignItems="center"
      justifyContent="center"
    >
      <Heading fontSize={36} lineHeight={textLineHeight(40)} color="$textMuted">
        {name
          .split(" ")
          .map((w) => w[0])
          .slice(0, 2)
          .join("")}
      </Heading>
    </YStack>
  );
}

function CreditCard({ credit, seen }: { credit: PersonCredit; seen: boolean }) {
  const router = useRouter();
  const t = credit.title;
  const year = yearOf(t.release_date);
  const path = titlePath({
    media_type: t.media_type as "movie" | "tv",
    tmdb_id: t.tmdb_id,
    name: t.name,
  });
  return (
    <PressRow
      role="link"
      label={year ? `${t.name} (${year})` : t.name}
      onPress={() => router.push(path)}
    >
      <Poster
        title={t.name}
        kind={t.media_type === "tv" ? "tv" : "film"}
        imageUrl={imageUrl(t.poster_path, "w185")}
        size="sm"
      />
      <YStack flex={1} gap={2}>
        <Body fontWeight="600">{t.name}</Body>
        <Body color="$textMuted" fontSize={13}>
          {[year, credit.role, seen ? "Seen" : null].filter(Boolean).join(" · ")}
        </Body>
      </YStack>
    </PressRow>
  );
}

function PersonBody({ person, seenTitleIds }: PersonData) {
  const [hideSeen, setHideSeen] = useState(false);
  const seen = useMemo(() => new Set(seenTitleIds ?? []), [seenTitleIds]);
  const allTitles = new Set(
    GROUPS.flatMap(({ key }) => person.credits[key].map((c) => c.title.id)),
  );
  const seenCount = [...allTitles].filter((id) => seen.has(id)).length;
  const groups = GROUPS.map(({ key, label }) => ({
    key,
    label,
    credits: person.credits[key].filter((c) => !(hideSeen && seen.has(c.title.id))),
  })).filter((g) => g.credits.length > 0);

  return (
    <YStack gap={28}>
      <XStack gap={16} alignItems="flex-end">
        <Photo name={person.name} path={person.profile_path} />
        <YStack flex={1} minWidth={0} gap={8}>
          <Heading fontSize={28} lineHeight={textLineHeight(30)} letterSpacing={-0.5}>
            {person.name}
          </Heading>
          {person.known_for_department ? (
            <Body color="$textMuted">Known for {person.known_for_department}</Body>
          ) : null}
        </YStack>
      </XStack>

      {seenTitleIds !== null && allTitles.size > 0 ? (
        <YStack gap={4}>
          <Body fontWeight="600">
            You&apos;ve seen {seenCount} of {allTitles.size}
          </Body>
          <Switch label="Hide what I've seen" checked={hideSeen} onChange={setHideSeen} />
        </YStack>
      ) : null}

      {person.biography ? <Body color="$textSoft">{person.biography}</Body> : null}

      {groups.map((group) => (
        <YStack key={group.key} gap={12}>
          <Heading fontSize={20}>{group.label}</Heading>
          {group.credits.map((c) => (
            <CreditCard key={`${c.title.id}:${c.role}`} credit={c} seen={seen.has(c.title.id)} />
          ))}
        </YStack>
      ))}

      {groups.length === 0 ? (
        <EmptyState title={hideSeen ? "You've seen all of it" : "No titles listed yet"} />
      ) : null}
    </YStack>
  );
}

/** A person: photo, name, what they're known for and their filmography by role. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useAuth();
  const signedIn = state.status === "ready" && state.signedIn;
  const authKnown = state.status !== "loading";
  const [loaded, setLoaded] = useState<Loaded<PersonData> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!authKnown) return;
    let stale = false;
    setLoaded(null);
    void loadPersonScreen(id, signedIn).then((next) => {
      if (!stale) setLoaded(next);
    });
    return () => {
      stale = true;
    };
  }, [authKnown, id, signedIn, attempt]);

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? (
        <Unavailable onRetry={() => setAttempt((n) => n + 1)} />
      ) : null}
      {loaded?.status === "ok" ? <PersonBody {...loaded.data} /> : null}
    </Scroller>
  );
}

import { track } from "@screenbuff/analytics";
import {
  cancelImport,
  getImportProgress,
  getLatestImport,
  getUnmatched,
  IMPORT_POLL_MS,
  kickChecks,
  kickPicks,
  ImportError,
  importSummary,
  skipItem,
  startImport,
  type ImportProgress,
  type UnmatchedItem,
} from "@screenbuff/db";
import {
  ImportFileError,
  MAX_FILE_BYTES,
  parseExport,
  type ImportSource,
} from "@screenbuff/importers";
import {
  Body,
  Button,
  Heading,
  ImportProgressCard,
  ImportSourceCard,
  UnmatchedRow,
} from "@screenbuff/ui";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { FindTitleSheet } from "../../components/FindTitleSheet";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";

const SOURCES: { source: ImportSource; name: string }[] = [
  { source: "letterboxd", name: "Letterboxd" },
  { source: "imdb", name: "IMDb" },
  { source: "trakt", name: "Trakt" },
];

// The same words as the web's import page.
function fileErrorCopy(code: ImportFileError["code"], sourceName: string): string {
  switch (code) {
    case "not_this_source":
      return `That doesn't look like a ${sourceName} export. Check you picked the right file.`;
    case "too_big":
      return "That file is over 50 MB. Export again, or try the separate files inside the .zip.";
    case "too_many_items":
      return "That's more than 25,000 items, more than one import can take. Email us and we'll help.";
    case "unreadable":
      return "We couldn't read that file.";
  }
}

const RUNNING_COPY = "You already have an import running.";
const START_FAILED_COPY = "We couldn't start the import. Try again in a moment.";

const isRunning = (p: ImportProgress | null) =>
  p !== null && (p.status === "queued" || p.status === "running");

/**
 * Import your history: pick the file you exported from Letterboxd, IMDb or Trakt. The file is
 * read on the phone; only the parsed entries are sent. Then this screen follows the job until it
 * is done and lists anything that could not be matched, so you can find it or skip it. The same
 * steps and words as the web's /settings/import.
 */
export default function ImportScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromWelcome = from === "welcome";

  const [loaded, setLoaded] = useState(false);
  const [jobId, setJobId] = useState<number | null>(null);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [unmatched, setUnmatched] = useState<UnmatchedItem[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [pollFailed, setPollFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const [finding, setFinding] = useState<UnmatchedItem | null>(null);
  // Bumped to make the screen look at the job again (after a match puts it back in line).
  const [refresh, setRefresh] = useState(0);
  // Jobs this screen watched running, so "import_completed" is sent once, and not just for
  // opening a screen whose import finished long ago.
  const sawRunning = useRef(new Set<number>());
  const reported = useRef(new Set<number>());

  const running = isRunning(progress);
  const status = progress?.status;

  // Opening the screen shows the newest import again, running or finished.
  useEffect(() => {
    let stale = false;
    (async () => {
      try {
        const client = supabase();
        const id = await getLatestImport(client);
        if (stale) return;
        if (id !== null) {
          const { data } = await client
            .from("import_jobs")
            .select("source")
            .eq("id", id)
            .maybeSingle();
          if (stale) return;
          setSource((data?.source as ImportSource | undefined) ?? null);
          setJobId(id);
        }
      } catch {
        // No earlier import to show; choosing a file still works.
      }
      if (!stale) setLoaded(true);
    })();
    return () => {
      stale = true;
    };
  }, []);

  // Follow the job: look now, and again every IMPORT_POLL_MS while it runs.
  useEffect(() => {
    if (jobId === null) return;
    let stale = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function look(id: number) {
      try {
        const client = supabase();
        const next = await getImportProgress(client, id);
        if (stale) return;
        setPollFailed(false);
        setProgress(next);
        if (next.status === "queued" || next.status === "running") {
          sawRunning.current.add(id);
          timer = setTimeout(() => void look(id), IMPORT_POLL_MS);
          return;
        }
        if (next.status === "done") {
          const items = await getUnmatched(client, id);
          if (stale) return;
          setUnmatched(items);
          if (sawRunning.current.has(id) && !reported.current.has(id)) {
            reported.current.add(id);
            track("import_completed", { source: source ?? "unknown", items: next.applied });
            // Rebuild picks now from the imported history, not at the next nightly run.
            void kickPicks(client).then((state) => {
              if (state === "failed") console.warn("Couldn't rebuild picks after import");
            });
            // The reviews and lists that came in are waiting to be checked.
            kickChecks(client);
          }
        }
      } catch {
        if (stale) return;
        // Offline or a hiccup: keep trying while we know the job is not finished.
        setPollFailed(true);
        timer = setTimeout(() => void look(id), IMPORT_POLL_MS);
      }
    }
    void look(jobId);
    return () => {
      stale = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, refresh, source]);

  /** Deletes a file if it can; a leftover in the cache folder is harmless, so failures are ignored. */
  function removeQuietly(uri: string) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // best effort
    }
  }

  async function choose(which: ImportSource, sourceName: string) {
    setError(undefined);
    setReading(true);
    try {
      let picked: DocumentPicker.DocumentPickerResult;
      try {
        picked = await DocumentPicker.getDocumentAsync({
          type: "*/*",
          copyToCacheDirectory: true,
          multiple: false,
        });
      } catch {
        setError(fileErrorCopy("unreadable", sourceName));
        return;
      }
      const asset = picked.canceled ? undefined : picked.assets[0];
      if (!asset) return;

      // Check the size first, so a huge file is never read into memory.
      let size = asset.size;
      if (size === undefined) {
        try {
          size = new File(asset.uri).size;
        } catch {
          size = undefined;
        }
      }
      if (size !== undefined && size > MAX_FILE_BYTES) {
        removeQuietly(asset.uri);
        setError(fileErrorCopy("too_big", sourceName));
        return;
      }

      let bundle;
      try {
        const bytes = await new File(asset.uri).bytes();
        bundle = parseExport(which, asset.name, new Uint8Array(bytes));
      } catch (e) {
        setError(fileErrorCopy(e instanceof ImportFileError ? e.code : "unreadable", sourceName));
        return;
      } finally {
        // The picker copied the file into this app's cache; once read it isn't needed.
        removeQuietly(asset.uri);
      }
      try {
        const id = await startImport(supabase(), bundle);
        track("import_started", { source: which });
        setUnmatched([]);
        setProgress(null);
        setSource(which);
        setJobId(id);
      } catch (e) {
        if (e instanceof ImportError && e.code === "import_running") {
          setError(RUNNING_COPY);
          // Show the job that is already running.
          const existing = await getLatestImport(supabase()).catch(() => null);
          if (existing !== null) {
            setJobId(existing);
            setRefresh((n) => n + 1);
          }
        } else if (e instanceof ImportError && e.code === "too_many_items") {
          setError(fileErrorCopy("too_many_items", sourceName));
        } else {
          setError(START_FAILED_COPY);
        }
      }
    } finally {
      setReading(false);
    }
  }

  async function stop() {
    if (jobId === null) return;
    try {
      await cancelImport(supabase(), jobId);
    } catch {
      setError("We couldn't stop the import. Try again in a moment.");
    }
    setRefresh((n) => n + 1);
  }

  async function skip(item: UnmatchedItem) {
    setUnmatched((current) => current.filter((u) => u.id !== item.id));
    try {
      await skipItem(supabase(), item.id);
    } catch {
      setUnmatched((current) =>
        current.some((u) => u.id === item.id) ? current : [...current, item],
      );
      setError("We couldn't skip that one. Try again.");
      return;
    }
    setRefresh((n) => n + 1);
  }

  return (
    <>
      <Scroller top={<TopBar />} edges={["top", "bottom"]}>
        <YStack gap={6}>
          <Heading fontSize={28}>Import your history</Heading>
          <Body color="$textMuted">
            Bring your diary, ratings and watchlist from another service. Choose the file you
            exported from it.
          </Body>
        </YStack>

        {progress ? (
          <YStack gap={12}>
            <ImportProgressCard
              summary={importSummary(progress)}
              done={progress.applied + progress.skipped + progress.unmatched}
              total={progress.total}
              running={running}
              onCancel={() => void stop()}
            />
            {running ? (
              <Body color="$textMuted">You can leave this page. We&apos;ll keep going.</Body>
            ) : null}
            {pollFailed ? (
              <Body role="alert" color="$danger">
                We couldn&apos;t check on your import just now. Trying again…
              </Body>
            ) : null}
          </YStack>
        ) : null}

        {fromWelcome && jobId !== null ? (
          <YStack>
            <Button label="Continue" onPress={() => router.replace("/home")} />
          </YStack>
        ) : null}

        {status === "done" && unmatched.length > 0 ? (
          <YStack gap={8}>
            <Heading fontSize={20}>Help us find these</Heading>
            <Body color="$textMuted">
              We couldn&apos;t tell which title these are. Find the right one, or skip it.
            </Body>
            <YStack>
              {unmatched.map((item) => (
                <UnmatchedRow
                  key={item.id}
                  name={item.name}
                  year={item.year}
                  onFind={() => setFinding(item)}
                  onSkip={() => void skip(item)}
                />
              ))}
            </YStack>
          </YStack>
        ) : null}

        <ErrorText>{error}</ErrorText>

        {/* Each card has its own id, since every one has a "Choose file" button. */}
        <YStack gap={12}>
          {SOURCES.map(({ source: which, name }) => (
            <YStack key={which} testID={`import-source-${which}`}>
              <ImportSourceCard
                source={which}
                onChoose={
                  running || reading || !loaded ? undefined : () => void choose(which, name)
                }
              />
            </YStack>
          ))}
          <YStack testID="import-source-serializd">
            <ImportSourceCard source="serializd" />
          </YStack>
          <Body color="$textMuted">
            Lists you import show on your profile like your other lists.
          </Body>
        </YStack>
      </Scroller>

      {finding ? (
        <FindTitleSheet
          item={finding}
          onClose={() => setFinding(null)}
          onMatched={() => {
            const matched = finding;
            setFinding(null);
            setUnmatched((current) => current.filter((u) => u.id !== matched.id));
            // The match puts a finished job back in line: follow it again.
            setRefresh((n) => n + 1);
          }}
        />
      ) : null}
    </>
  );
}

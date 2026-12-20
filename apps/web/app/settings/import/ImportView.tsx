"use client";

import { track } from "@screenbuff/analytics";
import {
  cancelImport,
  getImportProgress,
  getLatestImport,
  getUnmatched,
  IMPORT_POLL_MS,
  ImportError,
  importSummary,
  kickChecks,
  kickPicks,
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
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";
import { FindTitleDialog } from "./FindTitleDialog";

const SOURCES: { source: ImportSource; name: string }[] = [
  { source: "letterboxd", name: "Letterboxd" },
  { source: "imdb", name: "IMDb" },
  { source: "trakt", name: "Trakt" },
];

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
 * /settings/import: pick the file you exported from Letterboxd, IMDb or Trakt. The file is read
 * here in the browser; only the parsed entries are sent. Then this page follows the job until it
 * is done and lists anything that could not be matched, so you can find it or skip it.
 */
export function ImportView({
  initialJobId,
  initialSource,
  fromWelcome,
}: {
  initialJobId: number | null;
  initialSource: ImportSource | null;
  fromWelcome: boolean;
}) {
  const router = useRouter();
  const [jobId, setJobId] = useState(initialJobId);
  const [source, setSource] = useState(initialSource);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [unmatched, setUnmatched] = useState<UnmatchedItem[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [pollFailed, setPollFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const [finding, setFinding] = useState<UnmatchedItem | null>(null);
  // Bumped to make the page look at the job again (after a match puts it back in line).
  const [refresh, setRefresh] = useState(0);
  const inputs = useRef<Partial<Record<ImportSource, HTMLInputElement | null>>>({});
  // Jobs this page watched running, so "import_completed" is sent once, and not just for
  // opening a page whose import finished long ago.
  const sawRunning = useRef(new Set<number>());
  const reported = useRef(new Set<number>());

  const running = isRunning(progress);
  const status = progress?.status;

  // Follow the job: look now, and again every IMPORT_POLL_MS while it runs.
  useEffect(() => {
    if (jobId === null) return;
    let stale = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function look(id: number) {
      try {
        const client = createClient();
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
            void kickPicks(client);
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

  const chosen = useCallback(async (which: ImportSource, sourceName: string, file: File) => {
    setError(undefined);
    // Check the size first, so a huge file is never read into memory.
    if (file.size > MAX_FILE_BYTES) {
      setError(fileErrorCopy("too_big", sourceName));
      return;
    }
    setReading(true);
    try {
      let bundle;
      try {
        bundle = parseExport(which, file.name, new Uint8Array(await file.arrayBuffer()));
      } catch (e) {
        setError(fileErrorCopy(e instanceof ImportFileError ? e.code : "unreadable", sourceName));
        return;
      }
      try {
        const id = await startImport(createClient(), bundle);
        track("import_started", { source: which });
        setUnmatched([]);
        setProgress(null);
        setSource(which);
        setJobId(id);
      } catch (e) {
        if (e instanceof ImportError && e.code === "import_running") {
          setError(RUNNING_COPY);
          // Show the job that is already running.
          const existing = await getLatestImport(createClient()).catch(() => null);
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
  }, []);

  async function stop() {
    if (jobId === null) return;
    try {
      await cancelImport(createClient(), jobId);
    } catch {
      setError("We couldn't stop the import. Try again in a moment.");
    }
    setRefresh((n) => n + 1);
  }

  async function skip(item: UnmatchedItem) {
    setUnmatched((current) => current.filter((u) => u.id !== item.id));
    try {
      await skipItem(createClient(), item.id);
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
    <Content>
      <YStack gap={24} maxWidth={560}>
        <YStack gap={6}>
          <TextLink href="/settings/account" color="$textMuted">
            Your account
          </TextLink>
          <Heading render="h1" fontSize={32}>
            Import your history
          </Heading>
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
          <YStack alignItems="flex-start">
            <Button label="Continue" onPress={() => router.push("/home")} />
          </YStack>
        ) : null}

        {status === "done" && unmatched.length > 0 ? (
          <YStack gap={8}>
            <Heading render="h2" fontSize={20}>
              Help us find these
            </Heading>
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

        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}

        <YStack gap={12}>
          {SOURCES.map(({ source: which, name }) => (
            <YStack key={which}>
              <ImportSourceCard
                source={which}
                onChoose={running || reading ? undefined : () => inputs.current[which]?.click()}
              />
              <input
                ref={(el) => {
                  inputs.current[which] = el;
                }}
                type="file"
                hidden
                aria-label={`${name} export file`}
                accept=".zip,.csv,.json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // Reset so choosing the same file again still counts.
                  event.target.value = "";
                  if (file) void chosen(which, name, file);
                }}
              />
            </YStack>
          ))}
          <ImportSourceCard source="serializd" />
          <Body color="$textMuted">
            Lists you import show on your profile like your other lists.
          </Body>
        </YStack>
      </YStack>

      {finding ? (
        <FindTitleDialog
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
    </Content>
  );
}

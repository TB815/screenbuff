"use client";

import {
  IDEA_STATUSES,
  ideaErrorCopy,
  IDEAS_PAGE_SIZE,
  ideaStatusLabel,
  listIdeas,
  mergeIdea,
  removeIdea,
  restoreIdea,
  setIdeaStatus,
  STAFF_FAILED,
  type Idea,
  type IdeaStatus,
  type IdeaTab,
} from "@screenbuff/db";
import { Body, Button, RadioRow, Sheet, TextField } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";

/** Staff only: set the idea's status, merge it into another, or remove it (with Undo). */
export function StaffTools({
  idea,
  removed,
  onStatus,
  onRemoved,
}: {
  idea: Pick<Idea, "id" | "status">;
  removed: boolean;
  onStatus: (status: IdeaStatus) => void;
  onRemoved: (removed: boolean) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"status" | "merge" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Runs one staff action, then `done` if it worked. Closes the sheet either way. */
  async function run(job: () => Promise<void>, done: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await job();
      done();
    } catch (e) {
      setError(ideaErrorCopy(e, STAFF_FAILED));
    } finally {
      setBusy(false);
      setOpen(null);
    }
  }

  return (
    <section aria-label="Staff">
      <YStack gap={12} paddingTop={16} borderTopWidth={1} borderTopColor="$border">
        {removed ? (
          <XStack alignItems="center" flexWrap="wrap" gap={12}>
            <Body role="status">This idea is off the board.</Body>
            <Button
              label="Undo"
              variant="secondary"
              loading={busy}
              onPress={() =>
                void run(
                  () => restoreIdea(createClient(), idea.id),
                  () => onRemoved(false),
                )
              }
            />
          </XStack>
        ) : (
          <XStack flexWrap="wrap" gap={12}>
            <Button label="Set status" variant="secondary" onPress={() => setOpen("status")} />
            <Button label="Merge into…" variant="secondary" onPress={() => setOpen("merge")} />
            <Button
              label="Remove idea"
              variant="secondary"
              loading={busy && open === null}
              onPress={() =>
                void run(
                  () => removeIdea(createClient(), idea.id),
                  () => onRemoved(true),
                )
              }
            />
          </XStack>
        )}
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
      </YStack>
      <Sheet open={open === "status"} title="Set status" onClose={() => setOpen(null)}>
        <YStack role="radiogroup" aria-label="Status">
          {IDEA_STATUSES.map(({ id, label }) => (
            <RadioRow
              key={id}
              label={label}
              checked={id === idea.status}
              onChange={() =>
                void run(
                  () => setIdeaStatus(createClient(), idea.id, id),
                  () => onStatus(id),
                )
              }
            />
          ))}
        </YStack>
      </Sheet>
      <Sheet open={open === "merge"} title="Merge into…" onClose={() => setOpen(null)}>
        <MergePicker
          from={idea.id}
          busy={busy}
          onMerge={(into) =>
            void run(
              () => mergeIdea(createClient(), idea.id, into),
              () => router.push(`/ideas/${into}`),
            )
          }
        />
      </Sheet>
    </section>
  );
}

// "top" holds every idea that isn't shipped or declined; together these are all the sensible targets.
const MERGE_TABS: IdeaTab[] = ["top", "shipped"];
const MAX_PAGES = 10;

async function mergeTargets(from: number): Promise<Idea[]> {
  const client = createClient();
  const lists = await Promise.all(
    MERGE_TABS.map(async (tab) => {
      const all: Idea[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const next = await listIdeas(client, tab, page);
        all.push(...next);
        if (next.length < IDEAS_PAGE_SIZE) break;
      }
      return all;
    }),
  );
  return [...new Map(lists.flat().map((i) => [i.id, i])).values()].filter((i) => i.id !== from);
}

/** Pick the idea to merge into, then confirm: a merge has no Undo. */
function MergePicker({
  from,
  busy,
  onMerge,
}: {
  from: number;
  busy: boolean;
  onMerge: (into: number) => void;
}) {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState("");
  const [into, setInto] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    mergeTargets(from).then(
      (found) => live && setIdeas(found),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [from]);

  const wanted = filter.trim().toLowerCase();
  const shown = ideas?.filter((i) => i.title.toLowerCase().includes(wanted)) ?? [];
  return (
    <YStack gap={16} paddingTop={8}>
      <TextField
        label="Find an idea"
        value={filter}
        onChangeText={(text) => {
          setFilter(text);
          setInto(null); // never merge into one that is filtered out of sight
        }}
      />
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load the ideas just now.
        </Body>
      ) : !ideas ? (
        <Body color="$textMuted">Loading…</Body>
      ) : shown.length === 0 ? (
        <Body color="$textMuted">No ideas match.</Body>
      ) : (
        <YStack
          role="radiogroup"
          aria-label="Idea to merge into"
          maxHeight={320}
          overflow={"auto" as "scroll"}
        >
          {shown.map((i) => (
            <RadioRow
              key={i.id}
              label={i.title}
              description={`${i.votes} ${i.votes === 1 ? "vote" : "votes"} · ${ideaStatusLabel(i.status)}`}
              checked={i.id === into}
              onChange={() => setInto(i.id)}
            />
          ))}
        </YStack>
      )}
      <Body color="$textSoft">
        Its votes move to the idea you pick, and its link leads there. This can&apos;t be undone.
      </Body>
      <Button
        label="Merge ideas"
        disabled={into === null}
        loading={busy}
        onPress={() => into !== null && onMerge(into)}
      />
    </YStack>
  );
}

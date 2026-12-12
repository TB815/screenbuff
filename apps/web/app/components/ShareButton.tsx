"use client";

import { track } from "@screenbuff/analytics";
import type { CardRef } from "@screenbuff/db";
import { Button, ShareSheet } from "@screenbuff/ui";
import { useEffect, useRef, useState } from "react";
import { publicEnv } from "../../lib/env";
import {
  browserEnv,
  cardPath,
  fetchCardFile,
  pageLink,
  runCopyLink,
  runDownload,
  runShare,
  type ShareShape,
} from "../../lib/share-card";

const FAILED = "We couldn't make that card. Try again.";

type Ready = { status: "loading" } | { status: "ready"; file: File } | { status: "failed" };

/**
 * The card picture for the shape on screen, fetched as soon as the sheet opens and again when the
 * shape changes (one per shape is kept; a change in flight cancels the older fetch). Sharing needs
 * the file in hand at the tap, because browsers only allow it right after one.
 */
function useCardFile(card: CardRef, shape: ShareShape) {
  const cache = useRef(new Map<ShareShape, File>());
  const [state, setState] = useState<Ready>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(card);

  useEffect(() => {
    const cached = cache.current.get(shape);
    if (cached) {
      setState({ status: "ready", file: cached });
      return;
    }
    setState({ status: "loading" });
    const controller = new AbortController();
    fetchCardFile(card, shape, browserEnv(), controller.signal).then(
      (file) => {
        if (controller.signal.aborted) return;
        cache.current.set(shape, file);
        setState({ status: "ready", file });
      },
      () => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      },
    );
    return () => controller.abort();
    // The card is described by its key, so a new object for the same card doesn't refetch.
  }, [key, shape, attempt]);

  return { state, retry: () => setAttempt((n) => n + 1) };
}

/**
 * The share sheet for one card: preview, Story or Square, then Share, Download image or Copy link.
 * `path` is the page that goes with the card (what Copy link copies), like "/review/12".
 */
export function CardShareSheet({
  card,
  path,
  open,
  onClose,
}: {
  card: CardRef;
  path: string;
  open: boolean;
  onClose: () => void;
}) {
  const [shape, setShape] = useState<ShareShape>("story");
  const [acting, setActing] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const { state, retry } = useCardFile(card, shape);
  const link = pageLink(publicEnv().SITE_URL, path);
  // Never the text, names or titles: only what kind of card and how it was sent.
  const sent = (method: "share" | "download" | "copy_link") =>
    track("share_card_created", { kind: card.kind, shape, method });

  const failed = state.status === "failed";
  // A note about what was just tried wins; otherwise a failed picture says so.
  const text = note?.text ?? (failed ? FAILED : undefined);
  const isError = note ? note.error : failed;

  async function act(work: (file: File) => Promise<string | null>) {
    if (acting) return;
    // No picture yet (it failed): this press tries again.
    if (state.status !== "ready") {
      if (failed) retry();
      return;
    }
    setActing(true);
    setNote(null);
    try {
      const done = await work(state.file);
      if (done) setNote({ text: done, error: false });
    } catch {
      setNote({ text: FAILED, error: true });
    } finally {
      setActing(false);
    }
  }

  async function copyLink() {
    setNote(null);
    try {
      await runCopyLink({ link }, browserEnv());
      sent("copy_link");
      setNote({ text: "Link copied.", error: false });
    } catch {
      setNote({ text: "We couldn't copy that. Try again.", error: true });
    }
  }

  return (
    <ShareSheet
      open={open}
      onClose={onClose}
      previewUrl={cardPath(card, shape)}
      shape={shape}
      onShapeChange={(next) => {
        setShape(next);
        setNote(null);
      }}
      busy={acting || state.status === "loading"}
      message={text}
      error={isError}
      copyLinkAlwaysOn
      onShare={() =>
        void act(async (file) => {
          const outcome = await runShare({ file, link }, browserEnv());
          if (outcome === "cancelled") return null;
          sent(outcome === "shared" ? "share" : "download");
          return outcome === "shared" ? "Shared." : "Saved the image and copied the link.";
        })
      }
      onDownload={() =>
        void act(async (file) => {
          runDownload({ file, link }, browserEnv());
          sent("download");
          return "Saved the image.";
        })
      }
      // The link never needs the picture, so this works while it loads and after it fails.
      onCopyLink={() => void copyLink()}
    />
  );
}

/** A Share button that opens the share sheet for a card. */
export function ShareButton({
  card,
  path,
  label = "Share",
}: {
  card: CardRef;
  path: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button label={label} variant="secondary" onPress={() => setOpen(true)} />
      {open ? <CardShareSheet card={card} path={path} open onClose={() => setOpen(false)} /> : null}
    </>
  );
}

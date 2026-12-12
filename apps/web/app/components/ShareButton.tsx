"use client";

import { track } from "@screenbuff/analytics";
import type { CardRef } from "@screenbuff/db";
import { Button, ShareSheet, type ShareShape } from "@screenbuff/ui";
import { useState } from "react";
import { publicEnv } from "../../lib/env";
import {
  browserEnv,
  cardPath,
  pageLink,
  runCopyLink,
  runDownload,
  runShare,
} from "../../lib/share-card";

const FAILED = "We couldn't make that card. Try again.";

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
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const job = { card, shape, link: pageLink(publicEnv().SITE_URL, path) };
  // Never the text, names or titles: only what kind of card and how it was sent.
  const sent = (method: "share" | "download" | "copy_link") =>
    track("share_card_created", { kind: card.kind, shape, method });

  async function act(work: () => Promise<string | null>) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const text = await work();
      if (text) setNote({ text, error: false });
    } catch {
      setNote({ text: FAILED, error: true });
    } finally {
      setBusy(false);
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
      busy={busy}
      message={note?.text}
      error={note?.error}
      onShare={() =>
        void act(async () => {
          const outcome = await runShare(job, browserEnv());
          if (outcome === "cancelled") return null;
          sent(outcome === "shared" ? "share" : "download");
          return outcome === "shared" ? "Shared." : "Saved the image and copied the link.";
        })
      }
      onDownload={() =>
        void act(async () => {
          await runDownload(job, browserEnv());
          sent("download");
          return "Saved the image.";
        })
      }
      onCopyLink={() =>
        void act(async () => {
          await runCopyLink(job, browserEnv());
          sent("copy_link");
          return "Link copied.";
        })
      }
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

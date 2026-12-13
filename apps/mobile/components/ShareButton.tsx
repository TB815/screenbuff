import { track } from "@screenbuff/analytics";
import type { CardRef } from "@screenbuff/db";
import { Button, ShareSheet } from "@screenbuff/ui";
import { useEffect, useRef, useState } from "react";
import {
  CARD_FAILED,
  copyPageLink,
  fetchCardFile,
  shareCardFile,
  type ShareEnv,
  type ShareShape,
} from "../lib/share-card";
import { phoneShareEnv } from "../lib/share-env";

type Ready = { status: "loading" } | { status: "ready"; uri: string } | { status: "failed" };

/**
 * The card picture for the shape on screen, saved in the cache folder as soon as the sheet opens
 * and again when the shape changes (one per shape is kept). A change in flight cancels the older
 * download. Every file is deleted when the sheet closes.
 */
function useCardFile(env: ShareEnv, card: CardRef, shape: ShareShape) {
  const files = useRef(new Map<ShareShape, string>());
  const [state, setState] = useState<Ready>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(card);

  useEffect(() => {
    const cached = files.current.get(shape);
    if (cached) {
      setState({ status: "ready", uri: cached });
      return;
    }
    setState({ status: "loading" });
    const controller = new AbortController();
    fetchCardFile(card, shape, env, controller.signal).then(
      (uri) => {
        if (controller.signal.aborted) {
          env.remove(uri);
          return;
        }
        files.current.set(shape, uri);
        setState({ status: "ready", uri });
      },
      () => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      },
    );
    return () => controller.abort();
    // The card is described by its key, so a new object for the same card doesn't refetch.
  }, [key, shape, attempt]);

  // Leaving the sheet clears the pictures it saved.
  useEffect(() => {
    const saved = files.current;
    return () => {
      for (const uri of saved.values()) env.remove(uri);
      saved.clear();
    };
  }, [env]);

  return { state, retry: () => setAttempt((n) => n + 1) };
}

/**
 * The share sheet for one card: preview, Story or Square, then Share, which opens the phone's own
 * share sheet (its "Save Image" is how a card is saved to the photos), or Copy link.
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
  const [env] = useState(phoneShareEnv);
  const [shape, setShape] = useState<ShareShape>("story");
  const [acting, setActing] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const { state, retry } = useCardFile(env, card, shape);
  const failed = state.status === "failed";
  // A note about what was just tried wins; otherwise a failed picture says so.
  const text = note?.text ?? (failed ? CARD_FAILED : undefined);
  const isError = note ? note.error : failed;

  async function share() {
    if (acting) return;
    // No picture yet (it failed): this press tries again.
    if (state.status !== "ready") {
      if (failed) retry();
      return;
    }
    setActing(true);
    setNote(null);
    try {
      await shareCardFile(state.uri, env);
      // Never the text, names or titles: only what kind of card and how it was sent.
      track("share_card_created", { kind: card.kind, shape, method: "share" });
    } catch {
      setNote({ text: CARD_FAILED, error: true });
    } finally {
      setActing(false);
    }
  }

  async function copyLink() {
    setNote(null);
    try {
      await copyPageLink(path, env);
      track("share_card_created", { kind: card.kind, shape, method: "copy_link" });
      setNote({ text: "Link copied.", error: false });
    } catch {
      setNote({ text: "We couldn't copy that. Try again.", error: true });
    }
  }

  return (
    <ShareSheet
      open={open}
      onClose={onClose}
      previewUrl={state.status === "ready" ? state.uri : ""}
      shape={shape}
      onShapeChange={(next) => {
        setShape(next);
        setNote(null);
      }}
      busy={acting || state.status === "loading"}
      message={text}
      error={isError}
      copyLinkAlwaysOn
      onShare={() => void share()}
      // The link never needs the picture, so this works while it loads and after it fails.
      onCopyLink={() => void copyLink()}
    />
  );
}

/** A Share button that opens the share sheet for a card. `path` is the card's page, as on the website. */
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

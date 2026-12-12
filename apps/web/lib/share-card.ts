// Sharing a card image from the browser: the Web Share API where it can send a file, otherwise
// save the picture and copy the page's link. The picture comes from this site's own card route
// (the visitor's cookies travel with the request) and goes nowhere else.
import { APP_NAME } from "@screenbuff/config";
import { cardUrl, type CardRef, type CardShape } from "@screenbuff/db";

export type ShareShape = Exclude<CardShape, "link">;

/** The card's address on this site (relative, so it is always the same origin). */
export function cardPath(card: CardRef, shape: ShareShape): string {
  return cardUrl("", card, shape);
}

export function cardFileName(card: CardRef): string {
  return `${APP_NAME.toLowerCase()}-${card.kind}.png`;
}

/** The address of a page on the site, from its SITE_URL setting. */
export function pageLink(siteUrl: string, path: string): string {
  return `${siteUrl.replace(/\/+$/, "")}${path}`;
}

/** The browser's powers, so the logic can be tested without a browser. */
export interface ShareEnv {
  fetchImage(path: string, signal?: AbortSignal): Promise<Blob>;
  canShareFiles(file: File): boolean;
  share(file: File): Promise<void>;
  download(file: File): void;
  copy(text: string): Promise<void>;
}

export type ShareOutcome = "shared" | "downloaded" | "cancelled";

/** Fetches the card picture ahead of the tap (browsers only allow sharing right after a tap). */
export async function fetchCardFile(
  card: CardRef,
  shape: ShareShape,
  env: ShareEnv,
  signal?: AbortSignal,
): Promise<File> {
  const blob = await env.fetchImage(cardPath(card, shape), signal);
  return new File([blob], cardFileName(card), { type: "image/png" });
}

type Send = { file: File; link: string };
type SendLink = { link: string };

/**
 * Share: the share sheet with the picture, or (no file sharing here, or the browser refuses it)
 * save it and copy the link. The file is already in hand, so navigator.share runs straight from
 * the tap, with no waiting before it.
 */
export async function runShare({ file, link }: Send, env: ShareEnv): Promise<ShareOutcome> {
  if (env.canShareFiles(file)) {
    try {
      await env.share(file);
      return "shared";
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      // Closing the share sheet is not a failure.
      if (name === "AbortError") return "cancelled";
      // Refused (NotAllowedError) or not supported for files (TypeError): fall back below.
      if (name !== "NotAllowedError" && name !== "TypeError") throw error;
    }
  }
  env.download(file);
  // The picture is saved either way; a blocked clipboard only loses the link.
  await env.copy(link).catch(() => {});
  return "downloaded";
}

export function runDownload({ file }: Send, env: ShareEnv): void {
  env.download(file);
}

/** Copies the page's address (never the image's). */
export async function runCopyLink({ link }: SendLink, env: ShareEnv): Promise<void> {
  await env.copy(link);
}

export const CARD_TIMEOUT_MS = 15_000;

export function browserEnv(): ShareEnv {
  return {
    async fetchImage(path, signal) {
      const timeout = AbortSignal.timeout(CARD_TIMEOUT_MS);
      const response = await fetch(path, {
        credentials: "same-origin",
        signal: signal && "any" in AbortSignal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (!response.ok) throw new Error(`card_${response.status}`);
      return response.blob();
    },
    canShareFiles: (file) =>
      typeof navigator.canShare === "function" &&
      typeof navigator.share === "function" &&
      navigator.canShare({ files: [file] }),
    share: (file) => navigator.share({ files: [file] }),
    download(file) {
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    copy: (text) => navigator.clipboard.writeText(text),
  };
}

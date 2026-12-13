// Sharing a card image from the phone: download the PNG from the website's card route (with the
// person's sign-in token, which private and Wrapped cards need), then hand the file to the system
// share sheet. The phone's powers are passed in (ShareEnv), so the logic is testable without one.
import { APP_NAME } from "@screenbuff/config";
import { cardUrl, type CardRef } from "@screenbuff/db";

export type ShareShape = "story" | "square";

export const CARD_TIMEOUT_MS = 15_000;
export const CARD_FAILED = "We couldn't make that card. Try again.";

export interface ShareEnv {
  /** The site's address (SITE_URL), which serves the card images. */
  siteUrl: string;
  /** The signed-in person's access token, or null when signed out. */
  accessToken(): Promise<string | null>;
  /** Saves the picture in the cache folder and returns its file address. Rejects if cancelled. */
  download(
    url: string,
    headers: Record<string, string>,
    fileName: string,
    signal: AbortSignal,
  ): Promise<string>;
  /** Opens the system share sheet for the file. */
  share(uri: string): Promise<void>;
  /** Deletes a file, quietly. */
  remove(uri: string): void;
  /** Puts text on the phone's clipboard. */
  copy(text: string): Promise<void>;
}

/** A name per card and shape, so two cached pictures never overwrite each other. */
export function cardFileName(card: CardRef, shape: ShareShape, stamp: number): string {
  return `${APP_NAME.toLowerCase()}-${card.kind}-${shape}-${stamp}.png`;
}

/**
 * Downloads the card picture and returns where it was saved. It gives up after 15 seconds, or as
 * soon as `signal` is cancelled (the shape changed or the sheet closed).
 */
export async function fetchCardFile(
  card: CardRef,
  shape: ShareShape,
  env: ShareEnv,
  signal?: AbortSignal,
): Promise<string> {
  const token = await env.accessToken();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);
  const timer = setTimeout(stop, CARD_TIMEOUT_MS);
  try {
    // Cancelled while the token was being read: no download at all.
    if (controller.signal.aborted) throw new Error("card_cancelled");
    return await env.download(
      cardUrl(env.siteUrl, card, shape),
      headers,
      cardFileName(card, shape, Date.now()),
      controller.signal,
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

/** Opens the system share sheet (its own "Save Image" is how the phone saves a card). */
export async function shareCardFile(uri: string, env: ShareEnv): Promise<void> {
  await env.share(uri);
}

/** Copies the address of the page that goes with the card (never the picture's), like the website. */
export async function copyPageLink(path: string, env: ShareEnv): Promise<void> {
  await env.copy(`${env.siteUrl.replace(/\/+$/, "")}${path}`);
}

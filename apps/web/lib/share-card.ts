// Sharing a card image from the browser: the Web Share API where it can send a file, otherwise
// save the picture and copy the page's link. The picture comes from this site's own card route
// (the visitor's cookies travel with the request) and goes nowhere else.
import { cardUrl, type CardRef, type CardShape } from "@screenbuff/db";

export type ShareShape = Exclude<CardShape, "link">;

/** The card's address on this site (relative, so it is always the same origin). */
export function cardPath(card: CardRef, shape: ShareShape): string {
  return cardUrl("", card, shape);
}

export function cardFileName(card: CardRef): string {
  return `screenbuff-${card.kind}.png`;
}

/** The address of a page on the site, from its SITE_URL setting. */
export function pageLink(siteUrl: string, path: string): string {
  return `${siteUrl.replace(/\/+$/, "")}${path}`;
}

/** The browser's powers, so the logic can be tested without a browser. */
export interface ShareEnv {
  fetchImage(path: string): Promise<Blob>;
  canShareFiles(file: File): boolean;
  share(file: File): Promise<void>;
  download(file: File): void;
  copy(text: string): Promise<void>;
}

export type ShareOutcome = "shared" | "downloaded" | "cancelled";

type Job = { card: CardRef; shape: ShareShape; link: string };

async function makeFile(job: Job, env: ShareEnv): Promise<File> {
  const blob = await env.fetchImage(cardPath(job.card, job.shape));
  return new File([blob], cardFileName(job.card), { type: "image/png" });
}

/** Share: the share sheet with the picture, or (no file sharing here) save it and copy the link. */
export async function runShare(job: Job, env: ShareEnv): Promise<ShareOutcome> {
  const file = await makeFile(job, env);
  if (env.canShareFiles(file)) {
    try {
      await env.share(file);
      return "shared";
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      throw error;
    }
  }
  env.download(file);
  // The picture is saved either way; a blocked clipboard only loses the link.
  await env.copy(job.link).catch(() => {});
  return "downloaded";
}

export async function runDownload(job: Job, env: ShareEnv): Promise<void> {
  env.download(await makeFile(job, env));
}

/** Copies the page's address (never the image's). */
export async function runCopyLink(job: Job, env: ShareEnv): Promise<void> {
  await env.copy(job.link);
}

export function browserEnv(): ShareEnv {
  return {
    async fetchImage(path) {
      const response = await fetch(path, { credentials: "same-origin" });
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

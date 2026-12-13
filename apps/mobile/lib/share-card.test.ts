import { APP_NAME } from "@screenbuff/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARD_TIMEOUT_MS,
  cardFileName,
  copyPageLink,
  fetchCardFile,
  shareCardFile,
  type ShareEnv,
} from "./share-card";

const review = { kind: "review", logId: 12 } as const;

function env(over: Partial<ShareEnv> = {}) {
  const download = vi.fn<ShareEnv["download"]>(async () => "file:///c/a.png");
  const share = vi.fn<ShareEnv["share"]>(async () => {});
  const remove = vi.fn();
  const copy = vi.fn<ShareEnv["copy"]>(async () => {});
  const e: ShareEnv = {
    siteUrl: "https://screenbuff.test/",
    accessToken: async () => "tok123",
    download,
    share,
    remove,
    copy,
    ...over,
  };
  return { e, download, share, remove, copy };
}

describe("copyPageLink", () => {
  it("copies the page's address on the site, not the picture's", async () => {
    const { e, copy } = env();
    await copyPageLink("/review/12", e);
    expect(copy).toHaveBeenCalledWith("https://screenbuff.test/review/12");
  });

  it("copies the home page for Wrapped", async () => {
    const { e, copy } = env({ siteUrl: "https://screenbuff.test" });
    await copyPageLink("/", e);
    expect(copy).toHaveBeenCalledWith("https://screenbuff.test/");
  });

  it("fails when the clipboard does", async () => {
    const { e } = env({ copy: () => Promise.reject(new Error("no clipboard")) });
    await expect(copyPageLink("/list/3", e)).rejects.toThrow("no clipboard");
  });
});

afterEach(() => vi.useRealTimers());

describe("cardFileName", () => {
  it("names the file after the card, the shape and a stamp, so shapes never clash", () => {
    expect(cardFileName(review, "story", 5)).toBe(`${APP_NAME.toLowerCase()}-review-story-5.png`);
    expect(cardFileName({ kind: "wrapped", year: 2026, slide: 2 }, "square", 9)).toBe(
      `${APP_NAME.toLowerCase()}-wrapped-square-9.png`,
    );
  });
});

describe("fetchCardFile", () => {
  it("downloads the card from the site with the sign-in token", async () => {
    const { e, download } = env();
    const uri = await fetchCardFile(review, "story", e);
    expect(uri).toBe("file:///c/a.png");
    expect(download).toHaveBeenCalledTimes(1);
    const [url, headers] = download.mock.calls[0]!;
    expect(url).toBe("https://screenbuff.test/card/review/12?shape=story");
    expect(headers).toEqual({ Authorization: "Bearer tok123" });
  });

  it("sends no Authorization header when signed out", async () => {
    const { e, download } = env({ accessToken: async () => null });
    await fetchCardFile(review, "square", e);
    expect(download.mock.calls[0]![1]).toEqual({});
  });

  it("gives up after 15 seconds", async () => {
    vi.useFakeTimers();
    const { e } = env({
      download: (_u, _h, _n, signal) =>
        new Promise((_res, rej) =>
          signal?.addEventListener("abort", () => rej(new Error("aborted"))),
        ),
    });
    const result = fetchCardFile(review, "story", e).then(
      () => "ok",
      () => "failed",
    );
    await vi.advanceTimersByTimeAsync(CARD_TIMEOUT_MS + 1);
    expect(await result).toBe("failed");
  });

  it("stops when the caller cancels (the shape changed)", async () => {
    const controller = new AbortController();
    const { e } = env({
      download: (_u, _h, _n, signal) =>
        new Promise((_res, rej) =>
          signal?.addEventListener("abort", () => rej(new Error("aborted"))),
        ),
    });
    const result = fetchCardFile(review, "story", e, controller.signal).then(
      () => "ok",
      () => "failed",
    );
    controller.abort();
    expect(await result).toBe("failed");
  });

  it("passes a failed download on", async () => {
    const { e } = env({
      download: async () => {
        throw new Error("card_404");
      },
    });
    await expect(fetchCardFile(review, "story", e)).rejects.toThrow("card_404");
  });
});

describe("shareCardFile", () => {
  it("opens the share sheet for the file", async () => {
    const { e, share } = env();
    await shareCardFile("file:///c/a.png", e);
    expect(share).toHaveBeenCalledWith("file:///c/a.png");
  });

  it("passes a share failure on", async () => {
    const { e } = env({
      share: async () => {
        throw new Error("nope");
      },
    });
    await expect(shareCardFile("file:///c/a.png", e)).rejects.toThrow("nope");
  });
});

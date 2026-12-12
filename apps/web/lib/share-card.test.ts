import { APP_NAME } from "@screenbuff/config";
import { describe, expect, it, vi } from "vitest";
import {
  cardFileName,
  cardPath,
  fetchCardFile,
  pageLink,
  runCopyLink,
  runDownload,
  runShare,
  type ShareEnv,
} from "./share-card";

const review = { kind: "review", logId: 12 } as const;
const file = new File(["png"], "screenbuff-review.png", { type: "image/png" });
const link = "https://x.test/review/12";

describe("cardPath and cardFileName", () => {
  it("points at this site's own card route, for the shape", () => {
    expect(cardPath(review, "story")).toBe("/card/review/12?shape=story");
    expect(cardPath({ kind: "wrapped", year: 2025, slide: 3 }, "square")).toBe(
      "/card/wrapped/2025/3?shape=square",
    );
  });
  it("names the image after what it is", () => {
    expect(cardFileName(review)).toBe(`${APP_NAME.toLowerCase()}-review.png`);
    expect(cardFileName({ kind: "wrapped", year: 2025, slide: 3 })).toBe(
      `${APP_NAME.toLowerCase()}-wrapped.png`,
    );
  });
});

describe("pageLink", () => {
  it("joins the site address and the page path", () => {
    expect(pageLink("https://screenbuff.vercel.app/", "/review/12")).toBe(
      "https://screenbuff.vercel.app/review/12",
    );
    expect(pageLink("https://screenbuff.vercel.app", "/")).toBe("https://screenbuff.vercel.app/");
  });
});

function env(over: Partial<ShareEnv> = {}) {
  const share = vi.fn().mockResolvedValue(undefined);
  const download = vi.fn();
  const copy = vi.fn().mockResolvedValue(undefined);
  const fetchImage = vi.fn(async () => new Blob(["png"], { type: "image/png" }));
  const e = { fetchImage, canShareFiles: () => true, share, download, copy, ...over };
  return Object.assign(e, { share, download, copy, fetchImage }) as ShareEnv & {
    share: typeof share;
    download: typeof download;
    copy: typeof copy;
    fetchImage: typeof fetchImage;
  };
}

describe("fetchCardFile", () => {
  it("fetches this site's card and wraps it as a PNG file", async () => {
    const e = env();
    const made = await fetchCardFile(review, "square", e);
    expect(e.fetchImage).toHaveBeenCalledWith("/card/review/12?shape=square", undefined);
    expect(made.name).toBe(`${APP_NAME.toLowerCase()}-review.png`);
    expect(made.type).toBe("image/png");
  });
});

describe("runShare", () => {
  it("hands the ready picture to the share sheet where the browser allows files", async () => {
    const e = env();
    const pending = runShare({ file, link }, e);
    // Called before anything is awaited, so it still counts as part of the tap.
    expect(e.share).toHaveBeenCalledWith(file);
    expect(await pending).toBe("shared");
    expect(e.download).not.toHaveBeenCalled();
    expect(e.copy).not.toHaveBeenCalled();
  });
  it("saves the picture and copies the page link where files can't be shared", async () => {
    const e = env({ canShareFiles: () => false });
    expect(await runShare({ file, link }, e)).toBe("downloaded");
    expect(e.share).not.toHaveBeenCalled();
    expect(e.download).toHaveBeenCalledWith(file);
    expect(e.copy).toHaveBeenCalledWith(link);
  });
  it.each(["NotAllowedError", "TypeError"])(
    "falls back to save and copy when the browser refuses with %s",
    async (name) => {
      const e = env();
      e.share.mockRejectedValue(new DOMException("no", name));
      expect(await runShare({ file, link }, e)).toBe("downloaded");
      expect(e.download).toHaveBeenCalledWith(file);
      expect(e.copy).toHaveBeenCalledWith(link);
    },
  );
  it("falls back on a plain TypeError from share()", async () => {
    const e = env();
    e.share.mockRejectedValue(new TypeError("no files"));
    expect(await runShare({ file, link }, e)).toBe("downloaded");
  });
  it("treats closing the share sheet as nothing happening", async () => {
    const e = env();
    e.share.mockRejectedValue(new DOMException("closed", "AbortError"));
    expect(await runShare({ file, link }, e)).toBe("cancelled");
    expect(e.download).not.toHaveBeenCalled();
  });
  it("lets any other failure through", async () => {
    const e = env();
    e.share.mockRejectedValue(new Error("boom"));
    await expect(runShare({ file, link }, e)).rejects.toThrow("boom");
  });
});

describe("runDownload and runCopyLink", () => {
  it("save the ready picture, and copy the page address (no picture needed)", async () => {
    const e = env();
    runDownload({ file, link }, e);
    await runCopyLink({ link }, e);
    expect(e.download).toHaveBeenCalledWith(file);
    expect(e.copy).toHaveBeenCalledWith(link);
  });
});

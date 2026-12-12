import { describe, expect, it, vi } from "vitest";
import { cardFileName, cardPath, pageLink, runShare, type ShareEnv } from "./share-card";

const review = { kind: "review", logId: 12 } as const;

describe("cardPath and cardFileName", () => {
  it("points at this site's own card route, for the shape", () => {
    expect(cardPath(review, "story")).toBe("/card/review/12?shape=story");
    expect(cardPath({ kind: "wrapped", year: 2025, slide: 3 }, "square")).toBe(
      "/card/wrapped/2025/3?shape=square",
    );
  });
  it("names the image after what it is", () => {
    expect(cardFileName(review)).toBe("screenbuff-review.png");
    expect(cardFileName({ kind: "wrapped", year: 2025, slide: 3 })).toBe("screenbuff-wrapped.png");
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

function env(over: Partial<ShareEnv> = {}): ShareEnv & {
  share: ReturnType<typeof vi.fn>;
  download: ReturnType<typeof vi.fn>;
  copy: ReturnType<typeof vi.fn>;
} {
  const share = vi.fn().mockResolvedValue(undefined);
  const download = vi.fn();
  const copy = vi.fn().mockResolvedValue(undefined);
  return {
    fetchImage: async () => new Blob(["png"], { type: "image/png" }),
    canShareFiles: () => true,
    share,
    download,
    copy,
    ...over,
  } as never;
}

describe("runShare", () => {
  it("hands the picture to the share sheet where the browser allows files", async () => {
    const e = env();
    const outcome = await runShare(
      { card: review, shape: "story", link: "https://x.test/review/12" },
      e,
    );
    expect(outcome).toBe("shared");
    const file = e.share.mock.calls[0]![0] as File;
    expect(file.name).toBe("screenbuff-review.png");
    expect(file.type).toBe("image/png");
    expect(e.download).not.toHaveBeenCalled();
    expect(e.copy).not.toHaveBeenCalled();
  });
  it("saves the picture and copies the page link where files can't be shared", async () => {
    const e = env({ canShareFiles: () => false });
    const outcome = await runShare(
      { card: review, shape: "square", link: "https://x.test/review/12" },
      e,
    );
    expect(outcome).toBe("downloaded");
    expect(e.share).not.toHaveBeenCalled();
    expect(e.download).toHaveBeenCalledTimes(1);
    expect(e.copy).toHaveBeenCalledWith("https://x.test/review/12");
  });
  it("treats closing the share sheet as nothing happening", async () => {
    const e = env();
    e.share.mockRejectedValue(new DOMException("closed", "AbortError"));
    const outcome = await runShare({ card: review, shape: "story", link: "l" }, e);
    expect(outcome).toBe("cancelled");
    expect(e.download).not.toHaveBeenCalled();
  });
  it("lets a real failure through", async () => {
    const e = env({
      fetchImage: async () => {
        throw new Error("card_failed");
      },
    });
    await expect(runShare({ card: review, shape: "story", link: "l" }, e)).rejects.toThrow(
      "card_failed",
    );
  });
});

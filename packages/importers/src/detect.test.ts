import { describe, expect, it } from "vitest";
import { ImportFileError, MAX_FILE_BYTES, MAX_ITEMS, parseExport } from "./index.ts";

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof ImportFileError ? e.code : `other:${String(e)}`;
  }
  return undefined;
}

describe("parseExport guards", () => {
  it("rejects files over 50 MB as too_big", () => {
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    expect(codeOf(() => parseExport("letterboxd", "diary.csv", big))).toBe("too_big");
  });

  it("rejects more than 25,000 items as too_many_items", () => {
    const rows = ["Date,Name,Year,Letterboxd URI"];
    for (let i = 0; i < MAX_ITEMS + 1; i++)
      rows.push(`2026-01-01,Film ${i},2020,https://boxd.it/w${i}`);
    const bytes = new TextEncoder().encode(rows.join("\n"));
    expect(codeOf(() => parseExport("letterboxd", "watchlist.csv", bytes))).toBe("too_many_items");
    // exactly at the limit is fine
    const ok = new TextEncoder().encode(rows.slice(0, MAX_ITEMS + 1).join("\n"));
    expect(parseExport("letterboxd", "watchlist.csv", ok).items).toHaveLength(MAX_ITEMS);
  });

  it("rejects a PNG as unreadable", () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0xff, 0xfe,
    ]);
    expect(codeOf(() => parseExport("letterboxd", "photo.png", png))).toBe("unreadable");
    expect(codeOf(() => parseExport("imdb", "photo.csv", png))).toBe("unreadable");
    expect(codeOf(() => parseExport("trakt", "photo.json", png))).toBe("unreadable");
  });

  it("rejects a broken zip as unreadable", () => {
    const bad = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    expect(codeOf(() => parseExport("letterboxd", "x.zip", bad))).toBe("unreadable");
  });

  it("rejects the wrong kind of file for the source", () => {
    const csv = new TextEncoder().encode("a,b\n1,2\n");
    expect(codeOf(() => parseExport("letterboxd", "x.csv", csv))).toBe("not_this_source");
    expect(codeOf(() => parseExport("trakt", "x.json", new TextEncoder().encode("{}")))).toBe(
      "not_this_source",
    );
  });
});

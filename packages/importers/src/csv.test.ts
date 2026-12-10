import { describe, expect, it } from "vitest";
import { parseCsv, stripBom } from "./csv.ts";
import { parseExport } from "./index.ts";
import { letterboxdZip, readFixtureFolder, zipFiles } from "./test-helpers.ts";

describe("parseCsv", () => {
  it("strips a BOM and reads quoted commas, quotes and newlines", () => {
    const text = '﻿Name,Review\r\n"A, B","He said ""hi""\nthen left"\r\n';
    const { rows } = parseCsv(text);
    expect(rows).toEqual([{ Name: "A, B", Review: 'He said "hi"\nthen left' }]);
  });

  it("skips empty lines", () => {
    expect(parseCsv("A,B\n1,2\n\n3,4\n").rows).toHaveLength(2);
  });

  it("stripBom only removes a leading BOM", () => {
    expect(stripBom("﻿abc")).toBe("abc");
    expect(stripBom("abc")).toBe("abc");
  });
});

describe("letterboxd_messy_csv", () => {
  it("parses a BOM + CRLF export to exactly the same items as the clean one", () => {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const messy: Record<string, Uint8Array> = {};
    for (const [path, bytes] of Object.entries(readFixtureFolder("letterboxd"))) {
      const crlf = dec.decode(bytes).replace(/\r?\n/g, "\r\n");
      messy[path] = enc.encode("﻿" + crlf);
    }
    const clean = parseExport("letterboxd", "letterboxd.zip", letterboxdZip());
    const dirty = parseExport("letterboxd", "letterboxd.zip", zipFiles(messy));
    expect(dirty).toEqual(clean);
    const review = dirty.items.find((i) => i.kind === "log" && i.review)?.kind === "log";
    expect(review).toBe(true);
    // the film named 1917 survived as a name, and the accent survived
    const names = dirty.items.map((i) => i.title.name);
    expect(names).toContain("1917");
    expect(names).toContain("Amélie Rêve");
  });
});

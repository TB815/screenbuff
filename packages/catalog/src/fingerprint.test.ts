import { describe, expect, it } from "vitest";
import { fingerprintText, textMd5 } from "./fingerprint.ts";
import type { TitleExtras } from "./types.ts";

const fullMovie: TitleExtras = {
  media: "movie",
  tmdbId: 194,
  name: "Amélie",
  year: 2001,
  genres: ["Comedy", "Romance"],
  overview: "A shy waitress decides to change the lives of those around her.",
  tagline: "One person can change your life forever.",
  keywords: ["paris", "waitress"],
  originCountries: ["FR", "DE"],
  originalLanguage: "fr",
  makers: ["Jean-Pierre Jeunet"],
  cast: ["Audrey Tautou", "Mathieu Kassovitz"],
  availability: [{ providerId: 8, providerName: "Netflix", kind: "stream", displayPriority: 1 }],
};

const sparseShow: TitleExtras = {
  media: "tv",
  tmdbId: 5,
  name: "Mystery Show",
  year: null,
  genres: [],
  overview: null,
  tagline: null,
  keywords: [],
  originCountries: [],
  originalLanguage: null,
  makers: ["Ann Maker"],
  cast: [],
  availability: [],
};

describe("fingerprintText", () => {
  it("writes every line for a full movie", () => {
    expect(fingerprintText(fullMovie)).toBe(
      [
        "Amélie (2001)",
        "Movie",
        "Genres: Comedy, Romance",
        "Keywords: paris, waitress",
        "Directed by Jean-Pierre Jeunet",
        "Starring Audrey Tautou, Mathieu Kassovitz",
        "Original language: fr",
        "Country: FR, DE",
        "One person can change your life forever.",
        "A shy waitress decides to change the lives of those around her.",
      ].join("\n"),
    );
  });

  it("skips missing lines for a sparse show", () => {
    expect(fingerprintText(sparseShow)).toBe(["Mystery Show", "TV series", "Created by Ann Maker"].join("\n"));
  });

  it("keeps only the first 20 keywords", () => {
    const keywords = Array.from({ length: 25 }, (_, i) => `k${i}`);
    const text = fingerprintText({ ...sparseShow, keywords });
    expect(text).toContain(`Keywords: ${keywords.slice(0, 20).join(", ")}\n`);
    expect(text).not.toContain("k20");
  });

  it("caps the text at 2,000 characters", () => {
    const text = fingerprintText({ ...fullMovie, overview: "x".repeat(5000) });
    expect(text.length).toBe(2000);
    expect(text.startsWith("Amélie (2001)\nMovie\n")).toBe(true);
  });

  it("does not cut an emoji in half at the cap", () => {
    // Put a two-unit emoji right across the 2,000-character cap.
    const prefix = fingerprintText({ ...fullMovie, overview: "" });
    const overview = "y".repeat(2000 - prefix.length - 2) + "🎬" + "z".repeat(10);
    const text = fingerprintText({ ...fullMovie, overview });
    expect(text.length).toBe(1999);
    expect(text.endsWith("y")).toBe(true);
  });
});

describe("textMd5", () => {
  // Values from Postgres: select md5('Amélie'), md5('The quick brown fox'), md5('').
  it("matches Postgres md5 for UTF-8 text", () => {
    expect(textMd5("Amélie")).toBe("dd48c54e27ceb33418abcb450ae4764f");
  });

  it("matches Postgres md5 for ASCII and empty text", () => {
    expect(textMd5("The quick brown fox")).toBe("a2004f37730b9445670a738fa0fc9ee5");
    expect(textMd5("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
  });

  it("matches Postgres md5 for multi-line text with CJK and emoji", () => {
    expect(textMd5("Amélie (2001)\nMovie\n東京物語 🎬")).toBe("e94821a0cbe350f9e6b71eea81bf91ae");
  });

  it("handles text longer than one 64-byte block", () => {
    // select md5(repeat('a', 1000))
    expect(textMd5("a".repeat(1000))).toBe("cabe45dcc9ae5b66ba86600cca6b8ba8");
  });
});

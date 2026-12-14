// The text a title's fingerprint (its OpenAI embedding) is made from, and the md5 used to tell when
// that text changed. Pure TypeScript so it runs both in Deno (Edge Functions) and in vitest.
import type { TitleExtras } from "./types.ts";

const MAX_KEYWORDS = 20;
const MAX_TEXT_LENGTH = 2000;

/**
 * One line each, skipping empty ones: name (year), Movie/TV series, genres, keywords, directors or
 * creators, cast, original language, countries, tagline, overview. At most 2,000 characters.
 */
export function fingerprintText(e: TitleExtras): string {
  const list = (label: string, items: string[]) => (items.length > 0 ? `${label}${items.join(", ")}` : null);
  const lines = [
    e.year !== null ? `${e.name} (${e.year})` : e.name,
    e.media === "movie" ? "Movie" : "TV series",
    list("Genres: ", e.genres),
    list("Keywords: ", e.keywords.slice(0, MAX_KEYWORDS)),
    list(e.media === "movie" ? "Directed by " : "Created by ", e.makers),
    list("Starring ", e.cast),
    e.originalLanguage ? `Original language: ${e.originalLanguage}` : null,
    list("Country: ", e.originCountries),
    e.tagline,
    e.overview,
  ];
  let text = lines.filter((l): l is string => l !== null && l.trim() !== "").join("\n");
  if (text.length > MAX_TEXT_LENGTH) {
    text = text.slice(0, MAX_TEXT_LENGTH);
    // Never end on half of an emoji (a lone high surrogate isn't valid UTF-8).
    const last = text.charCodeAt(text.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
  }
  return text;
}

// ---------------------------------------------------------------- md5 (RFC 1321)

const SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15,
  21,
];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

/** Hex md5 of the UTF-8 bytes of `text`; equals Postgres `md5(text)` in a UTF-8 database. */
export function textMd5(text: string): string {
  const input = new TextEncoder().encode(text);
  // Pad: a 0x80 byte, zeros up to 56 mod 64, then the bit length as a 64-bit little-endian number.
  const padded = new Uint8Array((((input.length + 8) >> 6) + 1) * 64);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bits = input.length * 8;
  view.setUint32(padded.length - 8, bits >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bits / 2 ** 32), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const m = new Array<number>(16);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let j = 0; j < 16; j++) m[j] = view.getUint32(offset + j * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const sum = (a + f + K[i]! + m[g]!) | 0;
      const s = SHIFTS[i]!;
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << s) | (sum >>> (32 - s)))) | 0;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  let hex = "";
  for (const word of [a0, b0, c0, d0]) {
    for (let i = 0; i < 4; i++) hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
  }
  return hex;
}

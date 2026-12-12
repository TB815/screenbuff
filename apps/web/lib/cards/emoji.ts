// Emoji on share cards come from the Twemoji SVG files bundled with the app (@twemoji/svg;
// graphics CC-BY 4.0 by Twitter/X and contributors, see docs/credits.md). Each emoji is read from
// disk by its code points, so drawing a card never fetches anything. next.config.ts copies the
// folder into the card functions.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

/** True when this one character (grapheme) looks like an emoji. */
export function looksLikeEmoji(grapheme: string): boolean {
  return EMOJI.test(grapheme);
}

function folder(): string {
  return join(process.cwd(), "node_modules/@twemoji/svg");
}

const known = new Map<string, string | null>();

/**
 * The Twemoji file name (without ".svg") for one emoji grapheme, or null when there isn't one.
 * Twemoji names files by code point in hex joined with "-" (flags are their two regional letters,
 * skin tones and ZWJ sequences are the whole sequence); FE0F is left out unless the sequence has
 * a ZWJ, so both spellings are tried.
 */
export function emojiFile(grapheme: string): string | null {
  const cached = known.get(grapheme);
  if (cached !== undefined) return cached;
  const codes = Array.from(grapheme).map((ch) => (ch.codePointAt(0) ?? 0).toString(16));
  const bare = codes.filter((code) => code !== "fe0f");
  const names = grapheme.includes("\u200d")
    ? [codes.join("-"), bare.join("-")]
    : [bare.join("-"), codes.join("-")];
  let found: string | null = null;
  for (const name of names) {
    if (/^[0-9a-f]+(?:-[0-9a-f]+)*$/.test(name) && existsSync(join(folder(), `${name}.svg`))) {
      found = name;
      break;
    }
  }
  if (known.size < 5000) known.set(grapheme, found);
  return found;
}

const images = new Map<string, string>();

/** The emoji as an SVG data URL, for the drawing library, or null when there's no file. */
export function emojiDataUrl(grapheme: string): string | null {
  const name = emojiFile(grapheme);
  if (!name) return null;
  let url = images.get(name);
  if (!url) {
    const svg = readFileSync(join(folder(), `${name}.svg`));
    url = `data:image/svg+xml;base64,${svg.toString("base64")}`;
    if (images.size < 2000) images.set(name, url);
  }
  return url;
}

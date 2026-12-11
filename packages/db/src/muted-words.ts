// Muted words are matched on the person's own device, so their list never leaves their account.

/** Lowercase, no accents, spaces squeezed: what both the text and the phrases are compared as. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The first muted phrase (as it appears in `phrases`) that `text` contains, or null.
 * Ignores case and accents and matches whole words only: "Rose" matches "rose" but not "Roseanne".
 */
export function mutedMatch(text: string, phrases: string[]): string | null {
  const haystack = normalize(text);
  if (!haystack) return null;
  for (const phrase of phrases) {
    const needle = normalize(phrase);
    if (!needle) continue;
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])${escapeForPattern(needle)}(?![\\p{L}\\p{N}])`,
      "u",
    );
    if (pattern.test(haystack)) return phrase;
  }
  return null;
}

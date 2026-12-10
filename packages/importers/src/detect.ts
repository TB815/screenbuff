import { parseImdb } from "./imdb.ts";
import { parseLetterboxd } from "./letterboxd.ts";
import { parseTrakt } from "./trakt.ts";
import {
  ImportFileError,
  MAX_FILE_BYTES,
  MAX_ITEMS,
  type ImportBundle,
  type ImportSource,
  type TextFiles,
} from "./types.ts";
import { decodeText, isZip, readZipText } from "./zip.ts";

const parsers: Record<ImportSource, (files: TextFiles, fromZip: boolean) => ImportBundle> = {
  letterboxd: parseLetterboxd,
  imdb: parseImdb,
  trakt: parseTrakt,
};

/** Reads a .zip, .csv or .json export of `source`. Throws ImportFileError. */
export function parseExport(
  source: ImportSource,
  fileName: string,
  bytes: Uint8Array,
): ImportBundle {
  if (bytes.length > MAX_FILE_BYTES) throw new ImportFileError("too_big", "File is over 50 MB");

  let files: TextFiles;
  const fromZip = isZip(bytes);
  if (fromZip) {
    files = readZipText(bytes);
  } else if (/\.(csv|json)$/i.test(fileName)) {
    const text = decodeText(bytes);
    files = { [singleFilePath(fileName, text)]: text };
  } else {
    throw new ImportFileError("unreadable", "Expected a .zip, .csv or .json file");
  }

  const bundle = parsers[source](files, fromZip);
  // Nothing to bring in (every row unreadable, or the right file names with another service's
  // columns): say so now, instead of starting an import that finishes "Done! 0 added".
  if (bundle.items.length === 0) {
    throw new ImportFileError("not_this_source", "Nothing in this file could be read");
  }
  if (bundle.items.length > MAX_ITEMS) {
    throw new ImportFileError("too_many_items", `More than ${MAX_ITEMS} items`);
  }
  return bundle;
}

/** A lone Letterboxd list CSV can have any name; give it the `lists/` folder the parser looks for. */
function singleFilePath(fileName: string, text: string): string {
  const base = fileName.replace(/\\/g, "/").split("/").pop() ?? fileName;
  return /^Letterboxd list export/i.test(text) ? `lists/${base}` : base;
}

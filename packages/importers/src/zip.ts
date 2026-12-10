import { unzipSync } from "fflate";
import { stripBom } from "./csv.ts";
import { ImportFileError, MAX_FILE_BYTES, type TextFiles } from "./types.ts";

const TEXT_FILE = /\.(csv|json)$/i;

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/** Strict UTF-8 decode (BOM stripped). Throws `unreadable` for binary data. */
export function decodeText(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ImportFileError("unreadable", "File is not text");
  }
  if (text.includes("\u0000")) throw new ImportFileError("unreadable", "File is not text");
  return stripBom(text);
}

/** Reads the .csv and .json files of a zip into text, keyed by path (forward slashes). */
export function readZipText(bytes: Uint8Array): TextFiles {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (f) =>
        TEXT_FILE.test(f.name) &&
        !f.name.startsWith("__MACOSX/") &&
        f.originalSize <= MAX_FILE_BYTES,
    });
  } catch {
    throw new ImportFileError("unreadable", "Could not open the zip");
  }
  const out: TextFiles = {};
  for (const [name, data] of Object.entries(entries)) {
    out[name.replace(/\\/g, "/")] = decodeText(data);
  }
  return out;
}

// Test-only helpers (Node). Not exported from the package.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";

const FIXTURES = new URL("./fixtures/", import.meta.url);

export function fixturePath(...parts: string[]): string {
  return join(FIXTURES.pathname.replace(/^\/([A-Za-z]:)/, "$1"), ...parts);
}

export function readFixture(...parts: string[]): Uint8Array {
  return new Uint8Array(readFileSync(fixturePath(...parts)));
}

export function readFixtureText(...parts: string[]): string {
  return readFileSync(fixturePath(...parts), "utf8");
}

/** Every file under a fixture folder, keyed by its path inside the folder. */
export function readFixtureFolder(folder: string): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  const walk = (rel: string) => {
    for (const name of readdirSync(fixturePath(folder, rel))) {
      const next = rel ? `${rel}/${name}` : name;
      if (statSync(fixturePath(folder, next)).isDirectory()) walk(next);
      else out[next] = readFixture(folder, next);
    }
  };
  walk("");
  return out;
}

export function zipFiles(files: Record<string, Uint8Array | string>): Uint8Array {
  const enc = new TextEncoder();
  const entries: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(files))
    entries[k] = typeof v === "string" ? enc.encode(v) : v;
  return zipSync(entries);
}

export function letterboxdZip(): Uint8Array {
  return zipFiles(readFixtureFolder("letterboxd"));
}

import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The drawing library (Satori) needs .woff or .ttf files, not the .woff2 or variable fonts the
// pages use. Only the weights the card layouts use, so a cold start reads ~130 KB.
// Each path is written out in full so the build copies just these files into the deployed
// function (next.config.ts lists them too, to be sure).

export type CardFont = {
  name: string;
  data: Buffer;
  weight: 400 | 500 | 700 | 800;
  style: "normal";
};

async function font(name: string, weight: CardFont["weight"], file: Promise<Buffer>) {
  return { name, weight, style: "normal" as const, data: await file };
}

function load(): Promise<CardFont[]> {
  const cwd = process.cwd();
  return Promise.all([
    font(
      "Bagel Fat One",
      400,
      readFile(
        join(
          cwd,
          "node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff",
        ),
      ),
    ),
    font(
      "Gabarito",
      800,
      readFile(join(cwd, "node_modules/@fontsource/gabarito/files/gabarito-latin-800-normal.woff")),
    ),
    font(
      "Figtree",
      500,
      readFile(join(cwd, "node_modules/@fontsource/figtree/files/figtree-latin-500-normal.woff")),
    ),
    font(
      "Figtree",
      700,
      readFile(join(cwd, "node_modules/@fontsource/figtree/files/figtree-latin-700-normal.woff")),
    ),
    font(
      "Newsreader",
      400,
      readFile(
        join(cwd, "node_modules/@fontsource/newsreader/files/newsreader-latin-400-normal.woff"),
      ),
    ),
    font(
      "JetBrains Mono",
      500,
      readFile(
        join(
          cwd,
          "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff",
        ),
      ),
    ),
  ]);
}

let loading: Promise<CardFont[]> | undefined;

/** The card fonts, read from disk once per server instance. */
export function cardFonts(): Promise<CardFont[]> {
  loading ??= load().catch((error: unknown) => {
    loading = undefined; // try again next time rather than failing forever
    throw error;
  });
  return loading;
}

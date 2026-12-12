import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The drawing library (Satori) needs .woff or .ttf files, not the .woff2 or variable fonts the
// pages use. Only the weights the card layouts use, each as its "latin" and "latin-ext" file
// (~260 KB in all). Satori keeps one file per name and weight, so the latin-ext file is loaded
// as "<family> Ext" and the layouts list it second (render.tsx).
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

const FS = "node_modules/@fontsource";

function load(): Promise<CardFont[]> {
  const cwd = process.cwd();
  const read = (path: string) => readFile(join(cwd, path));
  return Promise.all([
    font(
      "Bagel Fat One",
      400,
      read(`${FS}/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff`),
    ),
    font(
      "Bagel Fat One Ext",
      400,
      read(`${FS}/bagel-fat-one/files/bagel-fat-one-latin-ext-400-normal.woff`),
    ),
    font("Gabarito", 800, read(`${FS}/gabarito/files/gabarito-latin-800-normal.woff`)),
    font("Gabarito Ext", 800, read(`${FS}/gabarito/files/gabarito-latin-ext-800-normal.woff`)),
    font("Figtree", 500, read(`${FS}/figtree/files/figtree-latin-500-normal.woff`)),
    font("Figtree Ext", 500, read(`${FS}/figtree/files/figtree-latin-ext-500-normal.woff`)),
    font("Figtree", 700, read(`${FS}/figtree/files/figtree-latin-700-normal.woff`)),
    font("Figtree Ext", 700, read(`${FS}/figtree/files/figtree-latin-ext-700-normal.woff`)),
    font("Newsreader", 400, read(`${FS}/newsreader/files/newsreader-latin-400-normal.woff`)),
    font(
      "Newsreader Ext",
      400,
      read(`${FS}/newsreader/files/newsreader-latin-ext-400-normal.woff`),
    ),
    font(
      "JetBrains Mono",
      500,
      read(`${FS}/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff`),
    ),
    font(
      "JetBrains Mono Ext",
      500,
      read(`${FS}/jetbrains-mono/files/jetbrains-mono-latin-ext-500-normal.woff`),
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

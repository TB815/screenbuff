import localFont from "next/font/local";

// The shared UI asks for fonts by their plain names ("Figtree", "Gabarito" and so on, see
// fontFamilies in @screenbuff/ui). next/font/google always renames fonts, so we use
// next/font/local with the same Google Fonts files (from the @fontsource packages) and keep
// the plain names. Next.js still self-hosts and preloads them. (Paths must be written out in full.)

export const bagelFatOne = localFont({
  src: "../node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2",
  weight: "400",
  display: "swap",
  declarations: [{ prop: "font-family", value: "Bagel Fat One" }],
});

export const gabarito = localFont({
  src: "../node_modules/@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2",
  weight: "400 900",
  display: "swap",
  declarations: [{ prop: "font-family", value: "Gabarito" }],
});

export const figtree = localFont({
  src: [
    {
      path: "../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-italic.woff2",
      style: "italic",
    },
  ],
  weight: "300 900",
  display: "swap",
  declarations: [{ prop: "font-family", value: "Figtree" }],
});

export const newsreader = localFont({
  src: [
    {
      path: "../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-italic.woff2",
      style: "italic",
    },
  ],
  weight: "200 800",
  display: "swap",
  preload: false,
  declarations: [{ prop: "font-family", value: "Newsreader" }],
});

export const jetbrainsMono = localFont({
  src: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  display: "swap",
  preload: false,
  declarations: [{ prop: "font-family", value: "JetBrains Mono" }],
});

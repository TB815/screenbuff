// Reads the small part of Markdown our legal pages use. Anything it doesn't know stays plain text, and
// nothing is ever treated as HTML.

export type LegalInline = { text: string; bold: boolean; href?: string };
export type LegalBlock =
  | { kind: "heading"; level: 2 | 3; inline: LegalInline[] }
  | { kind: "text"; inline: LegalInline[] }
  | { kind: "list"; ordered: boolean; items: LegalInline[][] }
  | { kind: "table"; head: string[]; rows: LegalInline[][][] };

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/;

/** Bold and links inside a line; a link may be inside bold text. */
export function parseInline(text: string, bold = false): LegalInline[] {
  const strong = bold ? null : /\*\*(.+?)\*\*/s.exec(text);
  const link = LINK.exec(text);
  if (strong && (!link || strong.index <= link.index)) {
    return [
      ...parseInline(text.slice(0, strong.index)),
      ...parseInline(strong[1]!, true),
      ...parseInline(text.slice(strong.index + strong[0].length)),
    ];
  }
  if (link) {
    return [
      ...parseInline(text.slice(0, link.index), bold),
      { text: link[1]!, bold, href: link[2]! },
      ...parseInline(text.slice(link.index + link[0].length), bold),
    ];
  }
  return text ? [{ text, bold }] : [];
}

const cells = (line: string) =>
  line
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

/** The parts of a page. A blank line ends a paragraph; a single line break stays a line break. */
export function parseLegal(body: string): LegalBlock[] {
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .flatMap((chunk) => {
      // A heading may be followed directly by its text.
      const lines = chunk.trim().split("\n");
      const heading = /^(#{1,3}) (.+)$/.exec(lines[0] ?? "");
      if (!heading) return [lines];
      return [[lines[0]!], lines.slice(1)];
    })
    .flatMap((lines): LegalBlock[] => {
      const first = lines[0]?.trim();
      if (!first) return [];
      const heading = /^(#{1,3}) (.+)$/.exec(first);
      if (heading) {
        const level = heading[1]!.length === 3 ? 3 : 2;
        return [{ kind: "heading", level, inline: parseInline(heading[2]!) }];
      }
      if (first.startsWith("|")) {
        const rows = lines.map((line) => cells(line.trim()));
        const data = rows.slice(1).filter((row) => !row.every((cell) => /^:?-+:?$/.test(cell)));
        return [
          {
            kind: "table",
            head: rows[0]!,
            rows: data.map((row) => row.map((c) => parseInline(c))),
          },
        ];
      }
      for (const [marker, ordered] of [
        [/^- /, false],
        [/^\d+\. /, true],
      ] as const) {
        if (lines.every((line) => marker.test(line.trim()))) {
          const items = lines.map((line) => parseInline(line.trim().replace(marker, "")));
          return [{ kind: "list", ordered, items }];
        }
      }
      return [{ kind: "text", inline: parseInline(lines.join("\n")) }];
    });
}

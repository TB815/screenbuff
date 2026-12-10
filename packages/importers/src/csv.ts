import Papa from "papaparse";

export type CsvRow = Record<string, string>;

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Parses CSV text with a header row. Handles BOM, CRLF, quoted commas/quotes/newlines. */
export function parseCsv(text: string): { headers: string[]; rows: CsvRow[] } {
  const result = Papa.parse<CsvRow>(stripBom(text), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return { headers: result.meta.fields ?? [], rows: result.data };
}

/** Trimmed cell value, "" when missing. */
export function cell(row: CsvRow, column: string): string {
  return (row[column] ?? "").trim();
}

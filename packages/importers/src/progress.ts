// What the apps show while an import runs. Pure: no database code, so every screen can share it.

export type ImportProgress = {
  status: "queued" | "running" | "done" | "cancelled" | "failed";
  total: number;
  applied: number;
  skipped: number;
  unmatched: number;
};

export function importSummary(p: ImportProgress): string {
  switch (p.status) {
    case "queued":
    case "running":
      return `Importing… ${p.applied + p.skipped + p.unmatched} of ${p.total}`;
    case "done":
      return (
        `Done! ${p.applied} added to your diary.` +
        (p.unmatched > 0 ? ` ${p.unmatched} need a hand.` : "")
      );
    case "cancelled":
      return "Import stopped.";
    case "failed":
      return "Something went wrong with this import. Try again in a little while.";
  }
}

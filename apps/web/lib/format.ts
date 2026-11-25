// Small text helpers shared by the title, person, search and Home pages.

/** The year of an ISO date ("2026-03-01" → 2026), or null. */
export function yearOf(date: string | null | undefined): number | null {
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return Number.isFinite(year) && year > 0 ? year : null;
}

/** 104 → "1h 44m", 45 → "45m". Null when unknown. */
export function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "2026 · 1h 44m · PG-13", leaving out whatever we don't know. */
export function titleMetaLine(t: {
  release_date: string | null;
  runtime_minutes: number | null;
  certification: string | null;
}): string {
  return [yearOf(t.release_date), formatRuntime(t.runtime_minutes), t.certification]
    .filter((part) => part !== null && part !== "")
    .join(" · ");
}

export function ratingCountLabel(total: number): string {
  if (total <= 0) return "No ratings yet";
  return total === 1 ? "1 rating" : `${total.toLocaleString("en-US")} ratings`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-03-02" → "Watched Mar 2". Reads the date as written, with no time zone shift. */
export function watchedLabel(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `Watched ${MONTHS[(month ?? 1) - 1]} ${day}`;
}

// Small text helpers shared by the web and mobile title, person, search, Home and diary screens.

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

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Today on this device's calendar, as "2026-11-25" (not UTC, so late evening is still today). */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "2026-11-02" → { day: "2", weekday: "Mon" }, for a diary row. No time zone shift. */
export function diaryDay(date: string): { day: string; weekday: string } {
  // A plain date read as UTC, so the day never moves.
  const d = new Date(`${date}T00:00:00Z`);
  return { day: String(d.getUTCDate()), weekday: WEEKDAYS[d.getUTCDay()] ?? "" };
}

/** "2026-11-02" → "November 2026", the diary's month header. */
export function monthHeading(date: string): string {
  const [year, month] = date.split("-").map(Number);
  return `${MONTH_NAMES[(month ?? 1) - 1]} ${year}`;
}

/** Diary entries grouped under the month they were watched ("November 2026"), in list order. */
export function groupByMonth<E extends { watched_on: string }>(
  entries: readonly E[],
): { month: string; entries: E[] }[] {
  const groups: { month: string; entries: E[] }[] = [];
  for (const entry of entries) {
    const month = monthHeading(entry.watched_on);
    const last = groups[groups.length - 1];
    if (last?.month === month) last.entries.push(entry);
    else groups.push({ month, entries: [entry] });
  }
  return groups;
}

/**
 * How long ago something happened, short: "now", "5m", "3h", "2d", then the date ("Mar 2", with
 * the year when it isn't this year). For comments.
 */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const date = `${MONTHS[then.getMonth()]} ${then.getDate()}`;
  return then.getFullYear() === now.getFullYear() ? date : `${date}, ${then.getFullYear()}`;
}

/** "0 likes", "1 like", "1,204 likes". */
export function likeCountLabel(count: number): string {
  return count === 1 ? "1 like" : `${count.toLocaleString("en-US")} likes`;
}

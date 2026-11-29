// Applied date, deadline and follow-up are calendar dates. The browser sends
// them as "YYYY-MM-DD", which the backend stores as midnight UTC, so they're
// always read back in UTC to avoid showing the previous day in the Americas.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in the user's local time zone, as "YYYY-MM-DD". */
export function todayInput(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** Value for an <input type="date"> from a stored ISO date. */
export function toDateInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

/** "YYYY-MM-DD" that is `days` days after today (local time). */
export function addDaysInput(days: number): string {
  const d = new Date(`${todayInput()}T00:00:00Z`);
  return new Date(d.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Format a real timestamp (e.g. when a status changed) in the user's time zone. */
export function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Whole days from today until the given date (negative if in the past). */
export function daysUntil(iso: string): number {
  const target = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${todayInput()}T00:00:00Z`);
  return Math.round((target - today) / DAY_MS);
}

/** Whole days since a timestamp (e.g. updatedAt), using real elapsed time. */
export function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / DAY_MS);
}

/** "today", "tomorrow", "in 3 days", "2 days ago". */
export function relativeDays(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/**
 * Calendar dates as YYYY-MM-DD in a given time zone (the browser's, in tests).
 * @param timeZone - An IANA time zone; undefined for this machine's.
 * @param now - The moment to read.
 * @returns The date.
 */
export function todayIn(timeZone: string | undefined, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * The month a date is in.
 * @param date - `YYYY-MM-DD`.
 * @returns `YYYY-MM`.
 */
export const monthOf = (date: string) => date.slice(0, 7);

/**
 * "2026-01" shifted by -1 is "2025-12".
 * @param month - `YYYY-MM`.
 * @param by - How many months; negative goes back.
 * @returns `YYYY-MM`.
 */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/**
 * A month's full name.
 * @param month - `YYYY-MM`; a full date works too.
 * @returns For example "March".
 */
export const monthName = (month: string) => NAMES[Number(month.slice(5, 7)) - 1];
/**
 * A month as the app writes it.
 * @param month - `YYYY-MM`.
 * @returns For example "March 2026".
 */
export const formatMonth = (month: string) => `${monthName(month)} ${month.slice(0, 4)}`;
/**
 * "2026-10-03" -> "Oct 3", as the app writes short dates.
 * @param date - `YYYY-MM-DD`.
 * @returns The text.
 */
export const shortDate = (date: string) => `${monthName(date.slice(0, 7)).slice(0, 3)} ${Number(date.slice(8, 10))}`;

/**
 * A time zone whose calendar date differs from UTC's right now, so any code that
 * turns a local date into a UTC instant (new Date("YYYY-MM-DD"), toISOString())
 * lands on the wrong day. The gate's "after 7 pm Eastern" case is one instance;
 * this picks a zone that shows the bug at any time of day.
 * @param now - The moment to choose for.
 * @returns An IANA time zone.
 */
export function zoneOffUtcDate(now = new Date()): string {
  return now.getUTCHours() < 10 ? "Pacific/Pago_Pago" /* UTC-11 */ : "Pacific/Kiritimati" /* UTC+14 */;
}

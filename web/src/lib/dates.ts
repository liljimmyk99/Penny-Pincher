/**
 * Calendar dates are `YYYY-MM-DD` strings and months are `YYYY-MM` (web/AGENTS.md
 * "Dates"). Everything here works on the strings or on local calendar fields,
 * never on UTC instants, so a time zone can't shift a date.
 */

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Two digits, with a leading zero when needed.
 * @param n - A month or day number.
 * @returns For example "03".
 */
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Today's local calendar date.
 * @param now - The instant to read the local date from. Tests pass a fixed one.
 * @returns `YYYY-MM-DD`.
 */
export function todayISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Whether a value, such as a `?month=` parameter, is a well-formed `YYYY-MM` month.
 * @param value - The text to check. Null, undefined and empty are not months.
 * @returns True for months 01 to 12 of any four-digit year.
 */
export function isMonth(value: string | null | undefined): value is string {
  return !!value && MONTH_RE.test(value);
}

/**
 * A real calendar date (rejects 2026-02-30).
 * @param value - The text to check, expected as `YYYY-MM-DD`.
 * @returns True when the day exists in that month and year.
 */
export function isDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  return Number(m[3]) <= daysInMonth(Number(m[1]), Number(m[2]));
}

/**
 * The month a calendar date falls in.
 * @param date - `YYYY-MM-DD`.
 * @returns `YYYY-MM`.
 */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/**
 * How many days a month has, leap years included.
 * @param year - The four-digit year.
 * @param month - 1 (January) to 12.
 * @returns 28 to 31.
 */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * "2026-01" shifted by -1 is "2025-12".
 * @param month - `YYYY-MM`.
 * @param by - Months to move; negative goes back.
 * @returns `YYYY-MM`.
 */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/**
 * First and last calendar date of a month.
 * @param month - `YYYY-MM`.
 * @returns Both dates as `YYYY-MM-DD`, both inside the month.
 */
export function monthBounds(month: string): { first: string; last: string } {
  const [y, m] = month.split("-").map(Number);
  return { first: `${month}-01`, last: `${month}-${pad(daysInMonth(y, m))}` };
}

/**
 * Where a new entry lands by default: today in the current month, else the 1st.
 * @param month - The month being added to, `YYYY-MM`.
 * @param today - Today as `YYYY-MM-DD`. Tests pass a fixed one.
 * @returns `YYYY-MM-DD`.
 */
export function defaultDateFor(month: string, today: string = todayISO()): string {
  return monthOf(today) === month ? today : `${month}-01`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * "2026-10" -> "October 2026".
 * @param month - `YYYY-MM`.
 * @returns The English month name and the year.
 */
export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/**
 * "2026-10" -> "October".
 * @param month - `YYYY-MM`.
 * @returns The English month name without the year.
 */
export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1];
}

/** "2026-10-03" -> "Oct 3" (or "3 Oct", "10-03": the user's date format, lib/format.ts). */
export { formatShortDate } from "./format";
import { formatShortDate as shortDate } from "./format";

/**
 * "2026-03-01" shifted by -1 day is "2026-02-28". Calendar arithmetic only, so no time zone applies.
 * @param date - `YYYY-MM-DD`.
 * @param days - Days to move; negative goes back.
 * @returns `YYYY-MM-DD`.
 */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * "2026-12-12" -> "Sat, Dec 12" (the weekday from local calendar fields, so no time zone applies).
 * @param date - `YYYY-MM-DD`.
 * @returns The weekday, then the date without its year in the user's date format.
 */
export function formatDayHeading(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${shortDate(date)}`;
}
